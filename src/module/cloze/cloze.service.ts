import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { DatabaseService } from '../../database/database.service';
import { VocabularyService } from '../vocabulary/vocabulary.service';
import { QueryPassageDto } from './dto/query-passage.dto';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { lockClozePassage } from './lock-passage';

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

  private buildShuffledWordBank(
    blanks: Array<{
      correctAnswer?: string | null;
      vocabSeed?: { word?: string | null; imageUrl?: string | null } | null;
    }>,
  ): { wordBank: string[]; wordBankItems: Array<{ word: string; imageUrl: string | null }> } {
    const map = new Map<string, string | null>();
    for (const b of blanks) {
      const w = (b.correctAnswer ?? b.vocabSeed?.word ?? '').trim();
      if (!w) continue;
      if (!map.has(w) || (!map.get(w) && b.vocabSeed?.imageUrl)) {
        map.set(w, b.vocabSeed?.imageUrl ?? null);
      }
    }
    const items = Array.from(map.entries()).map(([word, imageUrl]) => ({
      word,
      imageUrl,
    }));
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    return {
      wordBank: items.map((item) => item.word),
      wordBankItems: items,
    };
  }

  async getPassageDetail(idClozePassage: string) {
    const passage = await this.db.clozePassage.findUnique({
      where: { idClozePassage },
      include: {
        topic: { select: { idTopic: true, nameTopic: true } },
        blanks: {
          select: {
            idClozeBlank: true,
            position: true,
            correctAnswer: true,
            vocabSeed: { select: { word: true, imageUrl: true } },
          },
          orderBy: { position: 'asc' },
        },
      },
    });

    if (!passage || !passage.isActive) {
      throw new NotFoundException(`Passage ${idClozePassage} not found`);
    }

    const { wordBank, wordBankItems } = this.buildShuffledWordBank(passage.blanks);

    // Sanitize blanks: do not leak correctAnswer or vocabSeed to student
    const safeBlanks = passage.blanks.map((b) => ({
      idClozeBlank: b.idClozeBlank,
      position: b.position,
    }));

    return {
      ...passage,
      blanks: safeBlanks,
      wordBank,
      wordBankItems,
    };
  }

  async startAttempt(idUser: string, idClozePassage: string) {
    return this.db.$transaction(async (tx) => {
      await lockClozePassage(tx, idClozePassage);
      const passage = await tx.clozePassage.findUnique({
        where: { idClozePassage },
        include: {
          blanks: {
            select: {
              idClozeBlank: true,
              position: true,
              correctAnswer: true,
              vocabSeed: { select: { word: true, imageUrl: true } },
            },
            orderBy: { position: 'asc' },
          },
        },
      });

      if (!passage || !passage.isActive) {
        throw new NotFoundException(`Passage ${idClozePassage} not found`);
      }

      const { wordBank, wordBankItems } = this.buildShuffledWordBank(passage.blanks);

      const safeBlanks = passage.blanks.map((b) => ({
        idClozeBlank: b.idClozeBlank,
        position: b.position,
      }));

      // DEDUP window: if the same user has an unfinished attempt on this
      // passage that was started within the last DEDUP_WINDOW_MS ms, return
      // it as-is. Prevents accidental double-tap (or fast retry) from
      // creating duplicate ClozeAttempt rows. Older unfinished attempts are
      // treated as abandoned and a fresh attempt is created.
      const DEDUP_WINDOW_MS = 10_000;
      const recent = await tx.clozeAttempt.findFirst({
        where: {
          idUser,
          idClozePassage,
          finishedAt: null,
          startedAt: { gte: new Date(Date.now() - DEDUP_WINDOW_MS) },
        },
        orderBy: { startedAt: 'desc' },
      });
      if (recent) {
        return {
          idClozeAttempt: recent.idClozeAttempt,
          totalBlanks: recent.totalBlanks,
          blanks: safeBlanks,
          wordBank,
          wordBankItems,
          passageText: passage.passageText,
        };
      }

      const attempt = await tx.clozeAttempt.create({
        data: {
          idUser,
          idClozePassage,
          totalBlanks: passage.blanks.length,
        },
      });

      return {
        idClozeAttempt: attempt.idClozeAttempt,
        totalBlanks: attempt.totalBlanks,
        blanks: safeBlanks,
        wordBank,
        wordBankItems,
        passageText: passage.passageText,
      };
    });
  }

  async submitAttempt(idClozeAttempt: string, idUser: string, dto: SubmitAttemptDto) {
    const attempt = await this.db.clozeAttempt.findUnique({
      where: { idClozeAttempt, idUser },
      include: {
        passage: {
          include: {
            blanks: {
              orderBy: { position: 'asc' },
              include: {
                vocabSeed: { select: { word: true, meaning: true, imageUrl: true } },
              },
            },
          },
        },
      },
    });

    if (!attempt || attempt.idUser !== idUser) {
      throw new NotFoundException(`Attempt ${idClozeAttempt} not found`);
    }
    if (attempt.finishedAt) {
      throw new BadRequestException('Attempt already submitted');
    }

    const blanksById = new Map(attempt.passage.blanks.map((blank) => [blank.idClozeBlank, blank]));
    const submitted = new Map<string, string>();
    for (const { idClozeBlank, userAnswer } of dto.answers) {
      if (!blanksById.has(idClozeBlank) || submitted.has(idClozeBlank)) {
        throw new BadRequestException('Invalid or duplicate blank');
      }
      submitted.set(idClozeBlank, userAnswer.trim());
    }

    const results = attempt.passage.blanks.map((blank) => {
      const correctAnswer = blank.correctAnswer ?? blank.vocabSeed?.word ?? null;
      const userAnswer = submitted.get(blank.idClozeBlank) ?? '';
      return {
        idClozeBlank: blank.idClozeBlank,
        userAnswer,
        isCorrect: userAnswer.length > 0 && userAnswer.toLowerCase() === correctAnswer?.trim().toLowerCase(),
        correctAnswer,
        meaning: blank.vocabSeed?.meaning ?? null,
        imageUrl: blank.vocabSeed?.imageUrl ?? null,
      };
    });
    const correctCount = results.filter((result) => result.isCorrect).length;

    await this.db.$transaction(async (tx) => {
      const claim = await tx.clozeAttempt.updateMany({
        where: { idClozeAttempt, idUser, finishedAt: null },
        data: { correctCount, finishedAt: new Date() },
      });
      if (claim.count !== 1) {
        throw new BadRequestException('Attempt already submitted');
      }
      await tx.clozeBlankResult.createMany({
        data: results.map(({ idClozeBlank, userAnswer, isCorrect }) => ({
          idClozeAttempt, idClozeBlank, userAnswer, isCorrect,
        })),
      });
    });

    // SM-2 hook (non-fatal). Unanswered blanks do not count as vocabulary reviews.
    for (const r of results) {
      const blank = blanksById.get(r.idClozeBlank);
      if (r.userAnswer && blank?.idVocabSeed) {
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

  async getAttempt(idClozeAttempt: string, idUser: string) {
    const attempt = await this.db.clozeAttempt.findUnique({
      where: { idClozeAttempt, idUser },
      include: {
        passage: { select: { idClozePassage: true, title: true, passageText: true } },
        results: {
          orderBy: { blank: { position: 'asc' } },
          include: {
            blank: {
              include: {
                vocabSeed: { select: { word: true, meaning: true, imageUrl: true } },
              },
            },
          },
        },
      },
    });

    if (!attempt || attempt.idUser !== idUser) {
      throw new NotFoundException(`Attempt ${idClozeAttempt} not found`);
    }

    return attempt;
  }
}
