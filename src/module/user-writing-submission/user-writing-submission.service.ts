import { randomUUID } from 'node:crypto';
import { Interval } from '@nestjs/schedule';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CreateUserWritingSubmissionDto } from './dto/create-user-writing-submission.dto';
import { UpdateUserWritingSubmissionDto } from './dto/update-user-writing-submission.dto';
import { DatabaseService } from 'src/database/database.service';
import { RabbitMQService } from 'src/rabbitmq/rabbitmq.service';

@Injectable()
export class UserWritingSubmissionService {
  private readonly logger = new Logger(UserWritingSubmissionService.name);
  private pollingInFlight = false;

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly rabbitMQService: RabbitMQService,
  ) {}

  @Interval(15_000)
  async dispatchPendingWritingGrading(): Promise<void> {
    if (this.pollingInFlight) return;
    this.pollingInFlight = true;
    try {
      await this.dispatchWritingGrading();
    } finally {
      this.pollingInFlight = false;
    }
  }

  async dispatchWritingGrading(idTestResult?: string, submissionId?: string): Promise<void> {
    try {
      // Lightweight pre-check avoids opening interactive Prisma transactions every 15s on idle Neon DB
      if (this.databaseService.userWritingSubmission?.findFirst) {
        const hasPending = await this.databaseService.userWritingSubmission.findFirst({
          where: {
            gradingDispatchPending: true,
            ...(idTestResult ? { idTestResult } : {}),
            ...(submissionId ? { idWritingSubmission: submissionId } : {}),
          },
          select: { idWritingSubmission: true },
        });
        if (!hasPending) return;
      }

      for (let dispatched = 0; dispatched < 20; dispatched++) {
        if (!(await this.dispatchNextWritingGrading(idTestResult, submissionId))) return;
      }
    } catch (error) {
      this.logger.warn('Writing grading dispatch will retry', error);
    }
  }

  private async dispatchNextWritingGrading(idTestResult?: string, submissionId?: string): Promise<boolean> {
    return this.databaseService.$transaction(async (tx) => {
      const attemptFilter = idTestResult
        ? Prisma.sql`AND "idTestResult" = ${idTestResult}`
        : Prisma.empty;
      const submissionFilter = submissionId
        ? Prisma.sql`AND "idWritingSubmission" = ${submissionId}`
        : Prisma.empty;
      const pending = await tx.$queryRaw<{ idWritingSubmission: string }[]>`
        SELECT "idWritingSubmission"
        FROM "UserWritingSubmission"
        WHERE "gradingDispatchPending" = true ${attemptFilter} ${submissionFilter}
        ORDER BY "submittedAt", "idWritingSubmission"
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;
      if (!pending.length) return false;
      const submission = await tx.userWritingSubmission.findUniqueOrThrow({
        where: { idWritingSubmission: pending[0].idWritingSubmission },
        include: { writingTask: true },
      });
      await this.rabbitMQService.publishGradingWriteConfirmed({
        submissionId: submission.idWritingSubmission,
        userId: submission.idUser,
        type: submission.writingTask.taskType,
        submissionText: submission.submissionText,
        prompt: submission.writingTask.instructions || submission.writingTask.title,
        imageUrl: submission.writingTask.image,
        gradingRevision: submission.gradingRevision,
      });
      await tx.userWritingSubmission.update({
        where: { idWritingSubmission: submission.idWritingSubmission },
        data: { gradingDispatchPending: false },
      });
      return true;
    }, { maxWait: 10_000, timeout: 15_000 });
  }

  //Tạo submission + publish to queue để AI chấm điểm bất đồng bộ
  async createUserWritingSubmission(
    idTestResult: string,
    createUserWritingSubmissionDto: CreateUserWritingSubmissionDto,
  ) {
    const { idUser, idWritingTask, submissionText } =
      createUserWritingSubmissionDto;

    // ✅ Validate data first
    const [user, writingTask, testResult] = await Promise.all([
      this.databaseService.user.findUnique({ where: { idUser } }),
      this.databaseService.writingTask.findUnique({
        where: { idWritingTask },
        include: { test: true },
      }),
      this.databaseService.userTestResult.findUnique({
        where: { idTestResult },
      }),
    ]);

    if (!user) throw new NotFoundException('User not found');
    if (!writingTask) throw new NotFoundException('Writing task not found');
    if (!testResult || testResult.idUser !== idUser || testResult.idTest !== writingTask.idTest) {
      throw new NotFoundException('Writing attempt not found');
    }
    if (testResult.status !== 'IN_PROGRESS') {
      throw new BadRequestException('This test is not in progress.');
    }

    // NOTE: Quota/credit check removed — submissions are free for educational use.

    // Validate image URL format if present
    if (writingTask.image) {
      if (
        !writingTask.image.startsWith('http://') &&
        !writingTask.image.startsWith('https://')
      ) {
        this.logger.warn('⚠️ Image URL is not absolute:', writingTask.image);
        throw new BadRequestException(
          'Image URL must be an absolute URL (http:// or https://). Got: ' +
            writingTask.image,
        );
      }
    }

    const submission = await this.databaseService.$transaction(async (tx) => {
      const attempts = await tx.$queryRaw<{ idTestResult: string }[]>`
        SELECT "idTestResult" FROM "UserTestResult"
        WHERE "idTestResult" = ${idTestResult} AND "status" = 'IN_PROGRESS'
        FOR UPDATE
      `;
      if (!attempts.length) {
        throw new BadRequestException('This test is not in progress.');
      }
      const existing = await tx.userWritingSubmission.findFirst({
        where: { idTestResult, idWritingTask },
        select: { idWritingSubmission: true },
      });

      return existing
        ? await tx.userWritingSubmission.update({
            where: { idWritingSubmission: existing.idWritingSubmission },
            data: {
              submissionText,
              aiGradingStatus: 'PENDING',
              aiOverallScore: null,
              aiDetailedFeedback: Prisma.DbNull,
              gradedAt: null,
            },
          })
        : await tx.userWritingSubmission.create({
            data: {
              idUser,
              idWritingTask,
              idTestResult: idTestResult,
              submissionText,
              aiGradingStatus: 'PENDING',
            },
          });
    });

    // NOTE: Credit deduction removed — submissions are free for educational use.

    // ✅ Publish to grading queue for async AI processing
    await this.rabbitMQService.publishGradingWrite({
      submissionId: submission.idWritingSubmission,
      userId: submission.idUser,
      type: writingTask.taskType,
      submissionText,
      prompt: writingTask.instructions || writingTask.title,
      imageUrl: writingTask.image,
    });

    return {
      submissionId: submission.idWritingSubmission,
      aiGradingStatus: 'PENDING',
      paymentMethod: 'free',
      status: 202,
    };
  }

  // Lấy toàn bộ submissions theo user
  async findAllByIdUser(idUser: string) {
    const submissions =
      await this.databaseService.userWritingSubmission.findMany({
        where: { idUser },
        orderBy: { submittedAt: 'desc' },
        include: {
          writingTask: {
            select: { title: true, taskType: true },
          },
          testResult: {
            select: {
              bandScore: true,
              idTest: true,
            },
          },
        },
      });

    const data = submissions.map((sub) => ({
      idWritingSubmission: sub.idWritingSubmission,
      taskTitle: sub.writingTask?.title,
      submittedAt: sub.submittedAt,
      aiGradingStatus: sub.aiGradingStatus,
      bandScore: sub.testResult?.bandScore ?? 0,
      generalFeedback: (sub.aiDetailedFeedback as { generalFeedback?: string })
        ?.generalFeedback,
    }));

    return {
      message: 'User writing submissions retrieved successfully',
      data,
      status: 200,
    };
  }

  async findOne(idWritingSubmission: string, idUser: string) {
    const submission =
      await this.databaseService.userWritingSubmission.findUnique({
        where: { idWritingSubmission, idUser },
        include: {
          writingTask: true,
          user: { select: { idUser: true, nameUser: true, avatar: true } },
          testResult: {
            select: { bandScore: true },
          },
        },
      });

    if (!submission) throw new BadRequestException('Submission not found');

    return {
      message: 'Details retrieved successfully',
      data: {
        ...submission,
        bandScore: submission.testResult?.bandScore ?? 0,
      },
      status: 200,
    };
  }

  // Cập nhật submission (chấm lại nếu cần)
  async update(
    idWritingSubmission: string,
    updateDto: UpdateUserWritingSubmissionDto,
    idUser: string,
  ) {
    const submission =
      await this.databaseService.userWritingSubmission.findUnique({
        where: { idWritingSubmission, idUser },
        include: {
          writingTask: true,
        },
      });

    if (!submission) throw new BadRequestException('Submission not found');

    if (updateDto.regrade) {
      const updatedSubmission = await this.databaseService.userWritingSubmission.update({
        where: { idWritingSubmission, idUser },
        data: {
          gradingRevision: randomUUID(),
          gradingDispatchPending: true,
          aiGradingStatus: 'PENDING',
          aiOverallScore: null,
          aiDetailedFeedback: Prisma.DbNull,
          gradedAt: null,
        },
      });

      await this.dispatchWritingGrading(submission.idTestResult ?? undefined, idWritingSubmission);

      return {
        message: 'Regrade queued successfully',
        data: updatedSubmission,
        status: 202,
      };
    }

    const updatedSubmission =
      await this.databaseService.userWritingSubmission.update({
        where: { idWritingSubmission, idUser },
        data: { ...updateDto },
      });

    return {
      message: 'Submission updated successfully',
      data: updatedSubmission,
      status: 200,
    };
  }

  // Xóa submission
  async remove(idWritingSubmission: string, idUser: string) {
    const existing =
      await this.databaseService.userWritingSubmission.findUnique({
        where: { idWritingSubmission, idUser },
      });
    if (!existing)
      throw new BadRequestException('User writing submission not found');

    await this.databaseService.userWritingSubmission.delete({
      where: { idWritingSubmission, idUser },
    });

    return {
      message: 'User writing submission deleted successfully',
      status: 200,
    };
  }
}
