import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { QuestionType, TestStatus } from '@prisma/client';
import { DatabaseService } from 'src/database/database.service';
import { CreateManyUserAnswerDto } from './dto/create-many-user-answer.dto';

@Injectable()
export class UserAnswerService {
  constructor(private readonly databaseService: DatabaseService) {}

  async getProgress(idUser: string, idTestResult: string) {
    const data = await this.databaseService.userTestResult.findUnique({
      where: { idTestResult, idUser, status: TestStatus.IN_PROGRESS },
      select: {
        idTest: true,
        idTestResult: true,
        startedAt: true,
        userAnswers: {
          where: { idUser },
          select: { idQuestion: true, answerType: true, answerPayload: true },
        },
      },
    });
    if (!data) throw new NotFoundException('Test progress not found');
    return { data };
  }

  async saveProgress(
    idUser: string,
    idTestResult: string,
    { answers, replace }: CreateManyUserAnswerDto,
  ) {
    return this.databaseService.$transaction(async (tx) => {
      const attempt = await tx.userTestResult.findUnique({
        where: { idTestResult, idUser },
        select: { idTest: true, status: true },
      });
      if (!attempt) throw new NotFoundException('Test result not found');
      if (attempt.status !== TestStatus.IN_PROGRESS) {
        throw new BadRequestException('This test has already been submitted');
      }
      const ids = answers.map(({ idQuestion }) => idQuestion);
      const questions = await tx.question.findMany({
        where: {
          idQuestion: { in: ids },
          part: { idTest: attempt.idTest },
        },
        select: { idQuestion: true, questionType: true },
      });
      const types = new Map(questions.map((q) => [q.idQuestion, q.questionType]));
      if (types.size !== answers.length || new Set(ids).size !== ids.length) {
        throw new BadRequestException('Invalid or duplicate answer for this test.');
      }

      // Serialize draft writes with finalization on the attempt row.
      const submittedAt = new Date();
      const { count } = await tx.userTestResult.updateMany({
        where: { idTestResult, idUser, status: TestStatus.IN_PROGRESS },
        data: { updatedAt: submittedAt },
      });
      if (!count) {
        throw new BadRequestException('This test has already been submitted');
      }
      if (replace) {
        await tx.userAnswer.deleteMany({
          where: { idUser, idTestResult, idQuestion: { notIn: ids } },
        });
      }
      for (const answer of answers) {
        const { idQuestion, answerPayload } = answer;
        const answerType = types.get(idQuestion) as QuestionType;
        await tx.userAnswer.upsert({
          where: {
            idQuestion_idUser_idTestResult: { idQuestion, idUser, idTestResult },
          },
          update: { answerType, answerPayload, submittedAt },
          create: {
            idUser, idTestResult, idQuestion, answerType, answerPayload, submittedAt,
          },
        });
      }
      return {
        message: 'Progress saved successfully',
        count: answers.length,
        status: 200,
      };
    });
  }
}
