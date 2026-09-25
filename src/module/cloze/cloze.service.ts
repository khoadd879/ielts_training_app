import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { QueryPassageDto } from './dto/query-passage.dto';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';

@Injectable()
export class ClozeService {
  private readonly logger = new Logger(ClozeService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly vocabularyService: VocabularyService,
  ) {}

  async getPassages(filters: QueryPassageDto) {
    const where: { isActive: boolean; idTopic?: string; difficulty?: number } = { isActive: true };
    if (filters.idTopic) where.idTopic = filters.idTopic;
    if (filters.difficulty) where.difficulty = filters.difficulty;

    return this.db.clozePassage.findMany({
      where,
      include: {
        topic: { select: { idTopic: true, nameTopic: true } },
        _count: { select: { blanks: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getPassageDetail(idClozePassage: string) {
    const passage = await this.db.clozePassage.findUnique({
      where: { idClozePassage },
      include: {
        topic: { select: { idTopic: true, nameTopic: true } },
        blanks: {
          select: { idClozeBlank: true, position: true },
          orderBy: { position: 'asc' },
        },
      },
    });

    if (!passage || !passage.isActive) {
      throw new NotFoundException(`Passage ${idClozePassage} not found`);
    }

    return passage;
  }

  async startAttempt(idUser: string, idClozePassage: string) {
    const passage = await this.db.clozePassage.findUnique({
      where: { idClozePassage },
      include: { blanks: { select: { idClozeBlank: true, position: true } } },
    });

    if (!passage || !passage.isActive) {
      throw new NotFoundException(`Passage ${idClozePassage} not found`);
    }

    const attempt = await this.db.clozeAttempt.create({
      data: {
        idUser,
        idClozePassage,
        totalBlanks: passage.blanks.length,
      },
    });

    return {
      idClozeAttempt: attempt.idClozeAttempt,
      totalBlanks: attempt.totalBlanks,
      blanks: passage.blanks,
    };
  }

  async submitAttempt(idClozeAttempt: string, dto: SubmitAttemptDto) {
    const attempt = await this.db.clozeAttempt.findUnique({
      where: { idClozeAttempt },
      include: {
        passage: {
          include: {
            blanks: { include: { vocabSeed: { select: { word: true } } } },
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException(`Attempt ${idClozeAttempt} not found`);
    }
    if (attempt.finishedAt) {
      throw new BadRequestException('Attempt already submitted');
    }

    let correctCount = 0;
    const results: {
      idClozeBlank: string;
      userAnswer: string;
      isCorrect: boolean;
      correctAnswer: string | null;
    }[] = [];
    const blanksById = new Map(attempt.passage.blanks.map((b) => [b.idClozeBlank, b]));

    await this.db.$transaction(async (tx) => {
      for (const answer of dto.answers) {
        const blank = blanksById.get(answer.idClozeBlank);
        if (!blank) continue;

        const userNorm = answer.userAnswer.trim().toLowerCase();
        const expected = (blank.correctAnswer ?? blank.vocabSeed?.word ?? '').trim().toLowerCase();
        const isCorrect = expected.length > 0 && userNorm === expected;

        if (isCorrect) correctCount++;

        await tx.clozeBlankResult.upsert({
          where: {
            idClozeAttempt_idClozeBlank: { idClozeAttempt, idClozeBlank: blank.idClozeBlank },
          },
          create: {
            idClozeAttempt,
            idClozeBlank: blank.idClozeBlank,
            userAnswer: answer.userAnswer,
            isCorrect,
          },
          update: { userAnswer: answer.userAnswer, isCorrect },
        });

        results.push({
          idClozeBlank: blank.idClozeBlank,
          userAnswer: answer.userAnswer,
          isCorrect,
          correctAnswer: blank.correctAnswer ?? blank.vocabSeed?.word ?? null,
        });
      }

      await tx.clozeAttempt.update({
        where: { idClozeAttempt },
        data: { correctCount, finishedAt: new Date() },
      });
    });

    // SM-2 hook (non-fatal)
    for (const r of results) {
      const blank = blanksById.get(r.idClozeBlank);
      if (blank?.idVocabSeed) {
        try {
          await this.vocabularyService.applySm2ForSeed(
            attempt.idUser,
            blank.idVocabSeed,
            r.isCorrect ? 5 : 2,
          );
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          this.logger.warn(`SM-2 update failed for seed ${blank.idVocabSeed}: ${msg}`);
        }
      }
    }

    return {
      idClozeAttempt: attempt.idClozeAttempt,
      correctCount,
      totalBlanks: attempt.totalBlanks,
      results,
    };
  }

  async getAttempt(idClozeAttempt: string) {
    const attempt = await this.db.clozeAttempt.findUnique({
      where: { idClozeAttempt },
      include: {
        passage: { select: { idClozePassage: true, title: true, passageText: true } },
        results: {
          orderBy: { blank: { position: 'asc' } },
          include: {
            blank: { include: { vocabSeed: { select: { word: true, meaning: true } } } },
          },
        },
      },
    });

    if (!attempt) {
      throw new NotFoundException(`Attempt ${idClozeAttempt} not found`);
    }

    return attempt;
  }
}
