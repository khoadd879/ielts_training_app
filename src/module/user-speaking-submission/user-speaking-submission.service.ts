import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { Prisma } from '@prisma/client';
import { CreateUserSpeakingSubmissionDto } from './dto/create-user-speaking-submission.dto';
import { DatabaseService } from 'src/database/database.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { RabbitMQService } from 'src/rabbitmq/rabbitmq.service';

@Injectable()
export class UserSpeakingSubmissionService {
  private readonly logger = new Logger(UserSpeakingSubmissionService.name);
  private pollingInFlight = false;

  constructor(
    private readonly cloudinaryService: CloudinaryService,
    private readonly databaseService: DatabaseService,
    private readonly rabbitMQService: RabbitMQService,
  ) {}

  async uploadAudio(file: Express.Multer.File): Promise<string> {
    return (await this.cloudinaryService.uploadFile(file)).secure_url;
  }

  @Interval(15_000)
  async dispatchPendingSpeakingGrading(): Promise<void> {
    if (this.pollingInFlight) return;
    this.pollingInFlight = true;
    try {
      await this.dispatchSpeakingGrading();
    } finally {
      this.pollingInFlight = false;
    }
  }

  async dispatchSpeakingGrading(idTestResult?: string, idSpeakingSubmission?: string): Promise<void> {
    try {
      // Lightweight pre-check avoids opening interactive Prisma transactions every 15s on idle Neon DB
      if (this.databaseService.userSpeakingSubmission?.findFirst) {
        const hasPending = await this.databaseService.userSpeakingSubmission.findFirst({
          where: {
            gradingDispatchPending: true,
            ...(idTestResult ? { idTestResult } : {}),
            ...(idSpeakingSubmission ? { idSpeakingSubmission } : {}),
          },
          select: { idSpeakingSubmission: true },
        });
        if (!hasPending) return;
      }

      for (let dispatched = 0; dispatched < 20; dispatched++) {
        if (!(await this.dispatchNextSpeakingGrading(idTestResult, idSpeakingSubmission))) return;
      }
    } catch (error) {
      this.logger.warn('Speaking grading dispatch will retry', error);
    }
  }

  private async dispatchNextSpeakingGrading(
    idTestResult?: string,
    idSpeakingSubmission?: string,
  ): Promise<boolean> {
    return this.databaseService.$transaction(async (tx) => {
      const attemptFilter = idTestResult
        ? Prisma.sql`AND "idTestResult" = ${idTestResult}`
        : Prisma.empty;
      const submissionFilter = idSpeakingSubmission
        ? Prisma.sql`AND "idSpeakingSubmission" = ${idSpeakingSubmission}`
        : Prisma.empty;
      const pending = await tx.$queryRaw<{ idSpeakingSubmission: string }[]>`
        SELECT "idSpeakingSubmission"
        FROM "UserSpeakingSubmission"
        WHERE "gradingDispatchPending" = true ${attemptFilter} ${submissionFilter}
        ORDER BY "submittedAt", "idSpeakingSubmission"
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `;
      if (!pending.length) return false;

      const submission = await tx.userSpeakingSubmission.findUniqueOrThrow({
        where: { idSpeakingSubmission: pending[0].idSpeakingSubmission },
        include: { speakingTask: { include: { questions: { orderBy: { order: 'asc' } } } } },
      });
      const { speakingTask } = submission;
      const questionsText = speakingTask.questions
        .map((question) => {
          const subPrompts = question.subPrompts ? JSON.stringify(question.subPrompts) : '';
          return `Topic: ${question.topic ?? 'N/A'}\nMain Prompt: ${question.prompt}\nSub Prompts: ${subPrompts}`;
        })
        .join('\n\n');

      await this.rabbitMQService.publishGradingSpeakConfirmed({
        submissionId: submission.idSpeakingSubmission,
        userId: submission.idUser,
        audioUrl: submission.audioUrl,
        transcript: submission.transcript || undefined,
        taskTitle: `${speakingTask.title} - ${speakingTask.part}`,
        questionsText,
        gradingRevision: submission.gradingRevision,
      });
      await tx.userSpeakingSubmission.update({
        where: { idSpeakingSubmission: submission.idSpeakingSubmission },
        data: { gradingDispatchPending: false },
      });
      return true;
    }, { maxWait: 10_000, timeout: 15_000 });
  }

  async create(dto: CreateUserSpeakingSubmissionDto, file?: Express.Multer.File) {
    const { idUser, idSpeakingTask, idTestResult } = dto;
    const speakingTask = await this.databaseService.speakingTask.findUnique({
      where: { idSpeakingTask },
    });
    if (!speakingTask) throw new NotFoundException('Speaking task not found');

    if (idTestResult) {
      const attempt = await this.databaseService.userTestResult.findUnique({
        where: { idTestResult, idUser, idTest: speakingTask.idTest },
      });
      if (!attempt || attempt.status !== 'IN_PROGRESS') {
        throw new NotFoundException('Speaking attempt not found');
      }
    }

    const audioUrl = file ? await this.uploadAudio(file) : dto.audioUrl;
    if (!audioUrl) throw new BadRequestException('Audio is required');
    const grading = {
      audioUrl,
      transcript: dto.transcript || null,
      gradingRevision: randomUUID(),
      gradingDispatchPending: !idTestResult,
      aiGradingStatus: 'PENDING' as const,
      aiOverallScore: null,
      aiDetailedFeedback: Prisma.DbNull,
      gradedAt: null,
    };

    const submission = await this.databaseService.$transaction(async (tx) => {
      if (idTestResult) {
        const attempt = await tx.$queryRaw<{ idTestResult: string }[]>`
          SELECT "idTestResult" FROM "UserTestResult"
          WHERE "idTestResult" = ${idTestResult} AND "idUser" = ${idUser}
            AND "idTest" = ${speakingTask.idTest} AND "status" = 'IN_PROGRESS'
          FOR UPDATE
        `;
        if (!attempt.length) throw new NotFoundException('Speaking attempt not found');
        const existing = await tx.userSpeakingSubmission.findFirst({
          where: { idTestResult, idSpeakingTask },
          orderBy: { submittedAt: 'desc' },
          select: { idSpeakingSubmission: true },
        });
        if (existing) {
          return tx.userSpeakingSubmission.update({
            where: { idSpeakingSubmission: existing.idSpeakingSubmission },
            data: grading,
          });
        }
      }
      return tx.userSpeakingSubmission.create({
        data: { idUser, idSpeakingTask, idTestResult, ...grading },
      });
    });

    if (!idTestResult) await this.dispatchSpeakingGrading(undefined, submission.idSpeakingSubmission);

    return {
      message: idTestResult ? 'Speaking recording saved' : 'Submission received and queued for grading',
      data: { id: submission.idSpeakingSubmission },
      paymentMethod: 'free',
      status: 202,
    };
  }

  async findOne(idSpeakingSubmission: string, idUser: string) {
    const submission = await this.databaseService.userSpeakingSubmission.findUnique({
      where: { idSpeakingSubmission, idUser },
      include: { speakingTask: { include: { questions: true } } },
    });
    if (!submission) throw new NotFoundException('Speaking submission not found');
    return { data: submission };
  }
}
