import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Level, Prisma, ProficiencyLevel } from '@prisma/client';
import { CreateVocabularyDto } from './dto/create-vocabulary.dto';
import { UpdateVocabularyDto } from './dto/update-vocabulary.dto';
import { SubmitReviewDto, GetDueReviewDto, GetTierRecommendationDto } from './dto/review.dto';
import { CompleteDailyVocabDto, VocabAnswerDto, GetDailyVocabDto } from './dto/vocab-daily.dto';
import { GetDailySessionDto } from './dto/get-daily-session.dto';
import { DatabaseService } from 'src/database/database.service';
import { RabbitMQService } from 'src/rabbitmq/rabbitmq.service';
import { StreakService } from 'src/module/streak-service/streak-service.service';
import { getStudyDay } from 'src/core/utils/study-day.util';
import { updateXpToNext } from 'src/core/utils/xp.util';
import { GoogleGenAI } from '@google/genai';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import type { Cache } from '@nestjs/cache-manager';
import { endOfDay } from 'date-fns';
import { v4 as uuidv4 } from 'uuid';

export interface VocabCacheEntry {
  word: string;
  phonetic: string | null;
  meaning: string | null;
  example: string | null;
  loaiTuVung: string | null;
  VocabType?: string | null;
  level: string | null;
}

const VALID_VOCAB_TYPES = new Set([
  'NOUN',
  'VERB',
  'ADJECTIVE',
  'ADVERB',
  'PHRASE',
  'IDIOM',
  'PREPOSITION',
  'CONJUNCTION',
  'INTERJECTION',
]);

function normalizeSuggestedVocabType(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const upper = raw.trim().toUpperCase();
  if (!upper) return null;
  if (VALID_VOCAB_TYPES.has(upper)) return upper;
  if (upper === 'ADJ' || upper.startsWith('ADJECT')) return 'ADJECTIVE';
  if (upper === 'ADV' || upper.startsWith('ADVERB')) return 'ADVERB';
  if (upper === 'N' || upper.startsWith('NOUN')) return 'NOUN';
  if (upper === 'V' || upper.startsWith('VERB')) return 'VERB';
  if (upper === 'PREP' || upper.startsWith('PREPOS')) return 'PREPOSITION';
  if (upper === 'CONJ' || upper.startsWith('CONJUN')) return 'CONJUNCTION';
  if (upper.startsWith('PHRAS')) return 'PHRASE';
  if (upper.startsWith('IDIOM')) return 'IDIOM';
  return null;
}

function normalizeSuggestedLevel(raw: unknown, tier?: number | null): 'Low' | 'Mid' | 'High' | null {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase();
    if (upper === 'LOW' || upper === 'A1' || upper === 'A2') return 'Low';
    if (upper === 'MID' || upper === 'MEDIUM' || upper === 'B1' || upper === 'B2') return 'Mid';
    if (upper === 'HIGH' || upper === 'C1' || upper === 'C2') return 'High';
  }
  if (tier === 1) return 'Low';
  if (tier === 2) return 'Mid';
  if (tier === 3) return 'High';
  return null;
}

function normalizeVocabSuggestion(
  entry: Partial<VocabCacheEntry> & { word: string; tier?: number | null },
): VocabCacheEntry {
  const vocabType = normalizeSuggestedVocabType(entry.VocabType ?? entry.loaiTuVung);
  const level = normalizeSuggestedLevel(entry.level, entry.tier);
  return {
    word: entry.word,
    phonetic: entry.phonetic ?? null,
    meaning: entry.meaning ?? null,
    example: entry.example ?? null,
    loaiTuVung: vocabType,
    VocabType: vocabType,
    level,
  };
}

const VOCAB_CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours
export const DAILY_VOCAB_MIN_WORDS = 5;
export const DAILY_VOCAB_MIN_ACCURACY = 60;
export const DAILY_VOCAB_XP_REWARD = 20;

export interface DailyVocabAttemptState {
  attempted: boolean;
  accuracy: number;
  correct: number;
  total: number;
  passed: boolean;
  updatedAt: string;
}

interface SM2Result {
  repetitions: number;
  interval: number;
  easiness: number;
}

/** Fisher-Yates shuffle (in-place, returns same array). */
function shuffle<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

@Injectable()
export class VocabularyService {
  private readonly logger = new Logger(VocabularyService.name);
  private ai: GoogleGenAI | null = null;
  private readonly cachePrefix = 'vocab:';

  constructor(
    private readonly databaseService: DatabaseService,
    private readonly configService: ConfigService,
    private readonly rabbitMQService: RabbitMQService,
    @Inject(CACHE_MANAGER) private readonly cache: Cache,
    @Optional() private readonly streakService?: StreakService,
  ) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (apiKey) {
      this.ai = new GoogleGenAI({ apiKey });
    }
  }

  /**
   * SM-2 Spaced Repetition Algorithm
   * Based on Woźniak (1987)
   */
  sm2(quality: number, repetitions: number, easiness: number, interval: number): SM2Result {
    if (quality < 3) {
      return { repetitions: 0, interval: 1, easiness };
    }
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * easiness);

    repetitions++;
    easiness = easiness + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));

    return { repetitions, interval: Math.max(1, interval), easiness: Math.max(1.3, easiness) };
  }

  /**
   * Apply SM-2 for a VocabSeed → user mastery upsert.
   * Used by completeDailyVocab + cloze passage submission (per-blank).
   */
  async applySm2ForSeed(idUser: string, idVocabSeed: string, quality: number) {
    const seed = await this.databaseService.vocabSeed.findUnique({
      where: { idSeed: idVocabSeed },
    });
    if (!seed) {
      throw new BadRequestException('Vocab seed not found');
    }

    // Find-or-create user copy (clone from seed)
    let userVocab = await this.databaseService.vocabulary.findFirst({
      where: { idUser, word: seed.word },
    });
    if (!userVocab) {
      userVocab = await this.databaseService.vocabulary.create({
        data: {
          idUser,
          word: seed.word,
          meaning: seed.meaning,
          phonetic: seed.phonetic,
          imageUrl: seed.imageUrl ?? null,
          VocabType: seed.VocabType,
          sourceSeedId: seed.idSeed,
        },
      });
    }

    // Find-or-create mastery
    let mastery = await this.databaseService.vocabMastery.findUnique({
      where: { idVocab: userVocab.idVocab },
    });
    const repetitions = mastery?.timesReviewed ?? 0;
    const easiness = mastery?.easinessFactor ?? 2.5;
    const interval = mastery?.interval ?? 1;

    const result = this.sm2(quality, repetitions, easiness, interval);
    const nextReviewAt = new Date();
    nextReviewAt.setDate(nextReviewAt.getDate() + result.interval);

    // Proficiency map (independent of SM-2 scheduling)
    let status: ProficiencyLevel = mastery?.status ?? ProficiencyLevel.UNKNOWN;
    if (quality < 3) {
      status = ProficiencyLevel.WEAK;
    } else if (result.repetitions >= 5 && result.easiness >= 2.5) {
      status = ProficiencyLevel.MASTERED;
    } else if (result.repetitions >= 2) {
      status = ProficiencyLevel.STRONG;
    } else {
      status = ProficiencyLevel.MEDIUM;
    }

    const updated = await this.databaseService.vocabMastery.upsert({
      where: { idVocab: userVocab.idVocab },
      update: {
        timesReviewed: result.repetitions,
        easinessFactor: result.easiness,
        interval: result.interval,
        nextReviewAt,
        status,
      },
      create: {
        idVocab: userVocab.idVocab,
        timesReviewed: result.repetitions,
        easinessFactor: result.easiness,
        interval: result.interval,
        nextReviewAt,
        status,
      },
    });

    await this.databaseService.vocabulary.update({
      where: { idVocab: userVocab.idVocab },
      data: { lastReviewed: new Date() },
    });

    return {
      idVocab: userVocab.idVocab,
      idSeed: seed.idSeed,
      word: userVocab.word,
      status: updated.status,
      timesReviewed: updated.timesReviewed,
      interval: updated.interval,
      nextReviewAt: updated.nextReviewAt,
      easinessFactor: updated.easinessFactor,
    };
  }

  /**
   * Get vocabulary due for review today.
   * Filters by VocabMastery.nextReviewAt (scheduling) — proficiency (status) is independent.
   */
  async getDueReview(getDueReviewDto: GetDueReviewDto) {
    const { idUser, limit = 20 } = getDueReviewDto;
    const endOfToday = endOfDay(new Date());

    const list = await this.databaseService.vocabulary.findMany({
      where: {
        idUser,
        mastery: {
          OR: [
            { nextReviewAt: null }, // New words
            { nextReviewAt: { lte: endOfToday } }, // Due today or overdue
          ],
        },
      },
      include: {
        mastery: true,
        sourceSeed: { select: { imageUrl: true } },
      },
      take: limit,
    });

    // Sort in-app by mastery.nextReviewAt, then createdAt
    list.sort((a, b) => {
      const aTime = a.mastery?.nextReviewAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.mastery?.nextReviewAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    return list.map(({ sourceSeed, ...rest }) => ({
      ...rest,
      imageUrl: rest.imageUrl ?? sourceSeed?.imageUrl ?? null,
    }));
  }

  /**
   * Submit a review with quality rating.
   * Ownership check still needed (vocab is per-user); system vocab is gone post-R1.08.
   */
  async submitReview(submitReviewDto: SubmitReviewDto) {
    const { idVocab, idUser, quality } = submitReviewDto;

    const vocabulary = await this.databaseService.vocabulary.findUnique({
      where: { idVocab },
      include: { mastery: true },
    });

    if (!vocabulary) {
      throw new BadRequestException('Vocabulary not found');
    }

    if (vocabulary.idUser !== idUser) {
      throw new BadRequestException('Vocabulary does not belong to user');
    }

    const repetitions = vocabulary.mastery?.timesReviewed ?? 0;
    const easiness = vocabulary.mastery?.easinessFactor ?? 2.5;
    const interval = vocabulary.mastery?.interval ?? 1;

    const result = this.sm2(quality, repetitions, easiness, interval);
    const nextReviewAt = new Date();
    nextReviewAt.setDate(nextReviewAt.getDate() + result.interval);

    let status: ProficiencyLevel = vocabulary.mastery?.status ?? ProficiencyLevel.UNKNOWN;
    if (quality < 3) {
      status = ProficiencyLevel.WEAK;
    } else if (result.repetitions >= 5 && result.easiness >= 2.5) {
      status = ProficiencyLevel.MASTERED;
    } else if (result.repetitions >= 2) {
      status = ProficiencyLevel.STRONG;
    } else {
      status = ProficiencyLevel.MEDIUM;
    }

    const updated = await this.databaseService.vocabMastery.upsert({
      where: { idVocab },
      update: {
        timesReviewed: result.repetitions,
        easinessFactor: result.easiness,
        interval: result.interval,
        nextReviewAt,
        status,
      },
      create: {
        idVocab,
        timesReviewed: result.repetitions,
        easinessFactor: result.easiness,
        interval: result.interval,
        nextReviewAt,
        status,
      },
    });

    await this.databaseService.vocabulary.update({
      where: { idVocab },
      data: { lastReviewed: new Date() },
    });

    return {
      idVocab,
      word: vocabulary.word,
      status: updated.status,
      timesReviewed: updated.timesReviewed,
      interval: updated.interval,
      nextReviewAt: updated.nextReviewAt,
      easinessFactor: updated.easinessFactor,
    };
  }

  /**
   * Get tier recommendation based on user's target band.
   * Tier totals come from VocabSeed (shared pool); mastered counts via Vocabulary.sourceSeed.
   */
  async getTierRecommendation(getTierRecommendationDto: GetTierRecommendationDto) {
    const { idUser } = getTierRecommendationDto;

    const user = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!user) {
      throw new BadRequestException('User not found');
    }

    const vocabCount = await this.databaseService.vocabulary.count({ where: { idUser } });
    const targetBand = user.targetBandScore ?? null;

    let recommendedTier: number | null;
    if (targetBand === null) recommendedTier = null;
    else if (targetBand < 5.5) recommendedTier = 1;
    else if (targetBand < 6.5) recommendedTier = 2;
    else recommendedTier = 3;

    if (recommendedTier === null) {
      return {
        recommendedTier: null,
        vocabCount,
        masteredCount: 0,
        totalInTier: 0,
        masteryPercentage: 0,
        shouldProgress: false,
        targetBand,
      };
    }

    const totalInTier = await this.databaseService.vocabSeed.count({
      where: { tier: recommendedTier },
    });

    const masteredCount = await this.databaseService.vocabulary.count({
      where: {
        idUser,
        mastery: { status: ProficiencyLevel.MASTERED },
        sourceSeed: { tier: recommendedTier },
      },
    });

    const masteryPercentage = totalInTier > 0 ? (masteredCount / totalInTier) * 100 : 0;
    const shouldProgress = totalInTier > 0 && masteryPercentage >= 80;

    return {
      recommendedTier,
      vocabCount,
      masteredCount,
      totalInTier,
      masteryPercentage: Math.round(masteryPercentage * 10) / 10,
      shouldProgress,
      targetBand,
    };
  }

  /**
   * Create a user-owned custom vocab (no source seed).
   * Transaction: create Vocabulary + VocabMastery.
   */
  async createVocabulary(createVocabularyDto: CreateVocabularyDto) {
    const { idUser, idTopic, word, meaning, phonetic, example, imageUrl, VocabType, level } = createVocabularyDto;

    const existingUser = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!existingUser) {
      throw new BadRequestException('User not found');
    }

    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);

    const data = await this.databaseService.$transaction(async (tx) => {
      const vocab = await tx.vocabulary.create({
        data: {
          idUser,
          idTopic: idTopic ?? null,
          word,
          meaning,
          phonetic,
          example,
          imageUrl: imageUrl?.trim() || null,
          VocabType,
          level,
        },
      });
      await tx.vocabMastery.create({
        data: {
          idVocab: vocab.idVocab,
          nextReviewAt: tomorrow,
          status: ProficiencyLevel.UNKNOWN,
        },
      });
      return vocab;
    });

    return {
      message: 'Vocabulary created successfully',
      data,
      status: 200,
    };
  }

  async findAllByIdUser(
    idUser: string,
    pagination: { page: number; limit: number; skip: number },
  ) {
    const { page, limit, skip } = pagination;
    const [rows, total] = await this.databaseService.$transaction([
      this.databaseService.vocabulary.findMany({
        where: { idUser },
        include: { sourceSeed: { select: { imageUrl: true } } },
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.databaseService.vocabulary.count({ where: { idUser } }),
    ]);
    const data = rows.map(({ sourceSeed, ...rest }: any) => ({
      ...rest,
      imageUrl: rest.imageUrl ?? sourceSeed?.imageUrl ?? null,
    }));
    return {
      message: 'Vocabulary retrieved',
      data,
      status: 200,
      meta: { page, limit, total },
    };
  }

  async update(idVocab: string, updateVocabularyDto: UpdateVocabularyDto) {
    const { idUser, idTopic, word, meaning, phonetic, example, imageUrl, VocabType, level } = updateVocabularyDto;

    const existingVocabulary = await this.databaseService.vocabulary.findUnique({ where: { idVocab } });
    if (!existingVocabulary) throw new BadRequestException('Vocabulary not found');

    const existingUser = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!existingUser) throw new BadRequestException('User not found');

    const data = await this.databaseService.vocabulary.update({
      where: { idVocab },
      data: {
        idTopic,
        word,
        meaning,
        phonetic,
        example,
        ...(imageUrl !== undefined ? { imageUrl: imageUrl?.trim() || null } : {}),
        VocabType,
        level,
      },
    });

    return { message: 'Vocabulary updated successfully', data, status: 200 };
  }

  async remove(idVocab: string, idUser: string) {
    const existingVocabulary = await this.databaseService.vocabulary.findUnique({ where: { idVocab } });
    if (!existingVocabulary) throw new BadRequestException('Vocabulary not found');

    const existingUser = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!existingUser) throw new BadRequestException('User not found');

    const data = await this.databaseService.vocabulary.delete({ where: { idVocab } });
    return { message: 'Vocabulary deleted successfully', data, status: 200 };
  }

  async addVocabularyToTopic(idVocab: string, idTopic: string) {
    const existingVocabulary = await this.databaseService.vocabulary.findUnique({ where: { idVocab } });
    if (!existingVocabulary) throw new BadRequestException('Vocabulary not found');

    const existingTopic = await this.databaseService.topic.findUnique({ where: { idTopic } });
    if (!existingTopic) throw new BadRequestException('Topic not found');

    const data = await this.databaseService.vocabulary.update({
      where: { idVocab },
      data: { idTopic },
    });

    return { message: 'Vocabulary added to topic successfully', data, status: 200 };
  }

  private async lookupVocabWithGemini(word: string): Promise<VocabCacheEntry | null> {
    if (!this.ai) return null;
    const models = ['gemini-2.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest'];
    const prompt = `Provide an accurate IELTS Academic dictionary entry in JSON for the English word or phrase "${word}".
Return ONLY a JSON object with these exact keys:
{
  "phonetic": "<British IPA wrapped in slashes, e.g. /səˈsteɪnəbl/>",
  "meaning": "<concise, natural Vietnamese meaning>",
  "example": "<one natural IELTS Academic English sentence containing the word>",
  "VocabType": "<one of: NOUN, VERB, ADJECTIVE, ADVERB, PHRASE, IDIOM, PREPOSITION, CONJUNCTION, INTERJECTION>",
  "level": "<one of: Low, Mid, High>"
}`;

    for (const model of models) {
      try {
        const resp = await this.ai.models.generateContent({
          model,
          contents: prompt,
          config: { responseMimeType: 'application/json' },
        });
        const raw = resp.text?.trim() ?? '';
        const cleaned = raw.replace(/^```json\s*/i, '').replace(/```$/g, '').trim();
        const parsed = JSON.parse(cleaned) as Record<string, unknown>;
        const meaning = typeof parsed.meaning === 'string' ? parsed.meaning.trim() : '';
        if (!meaning) continue;

        return normalizeVocabSuggestion({
          word,
          phonetic: typeof parsed.phonetic === 'string' ? parsed.phonetic.trim() : null,
          meaning,
          example: typeof parsed.example === 'string' ? parsed.example.trim() : null,
          VocabType: typeof parsed.VocabType === 'string' ? parsed.VocabType : null,
          loaiTuVung: typeof parsed.loaiTuVung === 'string' ? parsed.loaiTuVung : null,
          level: typeof parsed.level === 'string' ? parsed.level : null,
        });
      } catch (err) {
        this.logger.warn(`Gemini vocab suggest failed on ${model} for "${word}": ${(err as Error).message}`);
      }
    }
    return null;
  }

  async suggest(word: string): Promise<VocabCacheEntry> {
    const lowerWord = word.toLowerCase().trim();
    const cacheKey = `${this.cachePrefix}${lowerWord}`;
    const cached = await this.cache.get<VocabCacheEntry>(cacheKey);
    if (cached) {
      this.logger.debug(`Cache hit for "${lowerWord}"`);
      return normalizeVocabSuggestion(cached);
    }
    throw new HttpException(
      { message: 'Use POST /vocabulary/suggest for fresh lookups', status: 410 },
      HttpStatus.GONE,
    );
  }

  async suggestPost(
    dto: { word: string },
    req: any,
  ): Promise<{ status: number; data?: VocabCacheEntry; jobId?: string; message?: string }> {
    const lowerWord = (dto.word ?? '').toLowerCase().trim();
    if (!lowerWord) throw new BadRequestException('word required');

    const cacheKey = `${this.cachePrefix}${lowerWord}`;
    const cached = await this.cache.get<VocabCacheEntry>(cacheKey);
    if (cached) {
      this.logger.debug(`Async suggest cache hit for "${lowerWord}"`);
      return { status: 200, data: normalizeVocabSuggestion(cached) };
    }

    // Check curated VocabSeed pool first for instant, verified IELTS suggestions
    if (typeof this.databaseService.vocabSeed?.findFirst === 'function') {
      const seed = await this.databaseService.vocabSeed.findFirst({
        where: { word: { equals: lowerWord, mode: 'insensitive' } },
      });
      if (seed) {
        const entry = normalizeVocabSuggestion({
          word: seed.word,
          phonetic: seed.phonetic ?? (seed.ipa ? `/${seed.ipa.replace(/^\/|\/$/g, '')}/` : null),
          meaning: seed.meaning,
          example: seed.example ?? null,
          VocabType: seed.VocabType,
          tier: seed.tier,
        });
        await this.cache.set(cacheKey, entry, VOCAB_CACHE_TTL);
        return { status: 200, data: entry };
      }
    }

    // Direct Gemini lookup when GEMINI_API_KEY is configured (no RabbitMQ worker dependency)
    if (this.ai) {
      const aiEntry = await this.lookupVocabWithGemini(lowerWord);
      if (aiEntry) {
        await this.cache.set(cacheKey, aiEntry, VOCAB_CACHE_TTL);
        return { status: 200, data: aiEntry };
      }
    }

    const existingJob = await this.cache.get<string>(`vocab-job-active:${lowerWord}`);
    if (existingJob) {
      return { status: 202, jobId: existingJob, message: 'Suggestion in progress' };
    }

    const jobId = uuidv4();
    await this.cache.set(`vocab-job-active:${lowerWord}`, jobId, 300_000);
    const requestedByUserId = req?.user?.userId ?? req?.user?.idUser ?? null;
    await this.rabbitMQService.publishVocabSuggest({
      jobId,
      word: lowerWord,
      requestedByUserId,
      enqueuedAt: new Date().toISOString(),
    });

    return { status: 202, jobId, message: 'Suggestion queued' };
  }

  async suggestResult(
    jobId: string,
    word: string,
  ): Promise<{ status: number; data?: VocabCacheEntry; message?: string }> {
    const lowerWord = (word ?? '').toLowerCase().trim();
    if (!jobId || !lowerWord) throw new BadRequestException('jobId and word required');

    const jobKey = `vocab-job:${lowerWord}:${jobId}`;
    const result = await this.cache.get<VocabCacheEntry>(jobKey);
    if (result) return { status: 200, data: normalizeVocabSuggestion(result) };

    const activeJob = await this.cache.get<string>(`vocab-job-active:${lowerWord}`);
    if (activeJob === jobId) return { status: 202, message: 'Still processing' };

    throw new NotFoundException('Job expired or not found');
  }

  /**
   * Get daily vocab from shared VocabSeed pool.
   * Excludes words user already has. Tier from VocabSeed (not Vocabulary).
   */
  async getDailyVocab(getDailyVocabDto: GetDailyVocabDto) {
    const { idUser, limit = 10 } = getDailyVocabDto;

    const user = await this.databaseService.user.findUnique({ where: { idUser } });
    if (!user) throw new BadRequestException('User not found');

    const targetBand = user.targetBandScore ?? null;
    const preferredTiers = targetBand !== null && targetBand >= 6.5 ? [2, 1] : [1, 2];

    const userWordTexts = await this.databaseService.vocabulary.findMany({
      where: { idUser },
      select: { word: true },
    });
    const existingWords = new Set(userWordTexts.map(w => w.word.toLowerCase()));

    let seedList = await this.databaseService.vocabSeed.findMany({
      where: {
        tier: { in: preferredTiers },
        word: { notIn: Array.from(existingWords) },
      },
      take: limit * 3,
    });
    seedList = shuffle(seedList).slice(0, limit);

    if (seedList.length < limit) {
      const existingIds = seedList.map(s => s.idSeed);
      const more = await this.databaseService.vocabSeed.findMany({
        where: {
          idSeed: { notIn: existingIds },
          word: { notIn: Array.from(existingWords) },
        },
        take: limit - seedList.length,
      });
      seedList.push(...more);
    }

    return seedList.map(s => ({
      idSeed: s.idSeed, // expose idSeed for FE compat (treat as idVocab when calling complete)
      idVocab: s.idSeed,
      word: s.word,
      phonetic: s.phonetic,
      meaning: s.meaning,
      example: s.example,
      imageUrl: s.imageUrl ?? null,
      VocabType: s.VocabType,
    }));
  }

  /**
   * Complete daily vocab exercise.
   * vocabId from FE is VocabSeed.idSeed (per getDailyVocab).
   * For each answer: find-or-create user copy + upsert mastery with simplified SM-2.
   */
  async completeDailyVocab(completeDailyVocabDto: CompleteDailyVocabDto) {
    const { idUser, answers } = completeDailyVocabDto;

    const results: Array<{ vocabId: string; word: string; status: ProficiencyLevel; isCorrect: boolean }> = [];
    let correctCount = 0;
    let incorrectCount = 0;

    for (const answer of answers) {
      const { vocabId, isCorrect } = answer;
      if (!vocabId) continue;

      // Support both VocabSeed.idSeed (new words) and Vocabulary.idVocab (due review words)
      let userVocab = await this.databaseService.vocabulary.findFirst({
        where: { idVocab: vocabId, idUser },
      });

      if (!userVocab) {
        const seed = await this.databaseService.vocabSeed.findUnique({ where: { idSeed: vocabId } });
        if (!seed) continue;

        userVocab = await this.databaseService.vocabulary.findFirst({
          where: { idUser, word: seed.word },
        });
        if (!userVocab) {
          userVocab = await this.databaseService.vocabulary.create({
            data: {
              idUser,
              word: seed.word,
              meaning: seed.meaning,
              phonetic: seed.phonetic,
              imageUrl: seed.imageUrl ?? null,
              VocabType: seed.VocabType,
              sourceSeedId: seed.idSeed,
            },
          });
        }
      }

      // Find-or-create mastery
      let mastery = await this.databaseService.vocabMastery.findUnique({
        where: { idVocab: userVocab.idVocab },
      });
      if (!mastery) {
        mastery = await this.databaseService.vocabMastery.create({
          data: { idVocab: userVocab.idVocab, status: ProficiencyLevel.UNKNOWN },
        });
      }

      // True SM-2 (Woźniak 1987): wrong answer resets repetitions=0, interval=1, status=WEAK
      const quality = isCorrect ? 5 : 1;
      const sm2Result = this.sm2(
        quality,
        mastery.timesReviewed ?? 0,
        mastery.easinessFactor ?? 2.5,
        mastery.interval ?? 1,
      );
      if (isCorrect) correctCount++;
      else incorrectCount++;

      let status: ProficiencyLevel = mastery.status;
      if (quality < 3) {
        status = ProficiencyLevel.WEAK;
      } else if (sm2Result.repetitions >= 5 && sm2Result.easiness >= 2.5) {
        status = ProficiencyLevel.MASTERED;
      } else if (sm2Result.repetitions >= 2) {
        status = ProficiencyLevel.STRONG;
      } else {
        status = ProficiencyLevel.MEDIUM;
      }

      const nextReviewAt = new Date();
      nextReviewAt.setDate(nextReviewAt.getDate() + sm2Result.interval);

      mastery = await this.databaseService.vocabMastery.update({
        where: { idVocab: userVocab.idVocab },
        data: {
          timesReviewed: sm2Result.repetitions,
          easinessFactor: sm2Result.easiness,
          interval: sm2Result.interval,
          nextReviewAt,
          status,
        },
      });

      await this.databaseService.vocabulary.update({
        where: { idVocab: userVocab.idVocab },
        data: { lastReviewed: new Date() },
      });

      results.push({
        vocabId: userVocab.idVocab,
        word: userVocab.word,
        status: mastery.status,
        isCorrect,
      });
    }

    const total = answers.length;
    const accuracy = total > 0 ? Math.round((correctCount / total) * 100) : 0;
    const passed = total >= DAILY_VOCAB_MIN_WORDS && accuracy >= DAILY_VOCAB_MIN_ACCURACY;
    const studyDay = getStudyDay();
    const dateKey = studyDay.toISOString().slice(0, 10);
    const attemptCacheKey = `daily-vocab-attempt:${idUser}:${dateKey}`;
    const rewardCacheKey = `daily-vocab-rewarded:${idUser}:${dateKey}`;

    let rewardedXp = 0;

    try {
      const prevAttempt = await this.cache.get<DailyVocabAttemptState>(attemptCacheKey);
      const mergedPassed = Boolean(prevAttempt?.passed || passed);
      await this.cache.set(
        attemptCacheKey,
        {
          attempted: true,
          accuracy,
          correct: correctCount,
          total,
          passed: mergedPassed,
          updatedAt: new Date().toISOString(),
        } satisfies DailyVocabAttemptState,
        VOCAB_CACHE_TTL,
      );
    } catch (error) {
      this.logger.warn(`Failed to cache daily vocab attempt for ${idUser}: ${(error as Error).message}`);
    }

    if (passed) {
      // 1. Mark Study Planner VOCABULARY task complete for today
      try {
        await this.databaseService.userDailyTaskCompletion.upsert({
          where: {
            idUser_idStudyPlan_taskType_date: {
              idUser,
              idStudyPlan: 'current-plan',
              taskType: 'VOCABULARY',
              date: studyDay,
            },
          },
          create: {
            idUser,
            idStudyPlan: 'current-plan',
            taskType: 'VOCABULARY',
            date: studyDay,
            completed: true,
            completedAt: new Date(),
          },
          update: {
            completed: true,
            completedAt: new Date(),
          },
        });
        await Promise.allSettled([
          this.cache.del(`weekly:${idUser}:0`),
          this.cache.del(`weekly:${idUser}:1`),
          this.cache.del(`plan:${idUser}:default`),
          this.cache.del(`study-plan:${idUser}:3`),
          this.cache.del(`study-plan:${idUser}:6`),
          this.cache.del(`study-plan:${idUser}:12`),
          this.cache.del(`proficiency:${idUser}`),
          this.cache.del(`stage-progress:${idUser}`),
        ]);
      } catch (error) {
        this.logger.warn(`Failed to mark VOCABULARY daily task for ${idUser}: ${(error as Error).message}`);
      }

      // 2. Update study streak (best-effort)
      try {
        await this.streakService?.updateStreak(idUser);
      } catch (error) {
        this.logger.warn(`Failed to update streak after daily vocab for ${idUser}: ${(error as Error).message}`);
      }

      // 3. Award XP at most once per Vietnam study day
      try {
        const alreadyRewarded = await this.cache.get<boolean>(rewardCacheKey);
        if (!alreadyRewarded) {
          const currentUser = await this.databaseService.user.findUnique({
            where: { idUser },
            select: { xp: true, level: true, xpToNext: true },
          });
          if (currentUser) {
            const levelOrder: Level[] = [Level.Low, Level.Mid, Level.High, Level.Great];
            let newXp = (currentUser.xp ?? 0) + DAILY_VOCAB_XP_REWARD;
            let currentLevel: Level = currentUser.level ?? Level.Low;
            let xpToNext = currentUser.xpToNext ?? updateXpToNext(currentLevel);

            let idx = levelOrder.indexOf(currentLevel);
            while (idx >= 0 && idx < levelOrder.length - 1 && newXp >= xpToNext) {
              newXp -= xpToNext;
              idx += 1;
              currentLevel = levelOrder[idx];
              xpToNext = updateXpToNext(currentLevel);
            }

            await this.databaseService.user.update({
              where: { idUser },
              data: { xp: newXp, level: currentLevel, xpToNext },
            });
            rewardedXp = DAILY_VOCAB_XP_REWARD;
            await this.cache.set(rewardCacheKey, true, VOCAB_CACHE_TTL);
          }
        }
      } catch (error) {
        this.logger.warn(`Failed to award XP after daily vocab for ${idUser}: ${(error as Error).message}`);
      }
    }

    return {
      summary: {
        total,
        correct: correctCount,
        incorrect: incorrectCount,
        accuracy,
        passed,
        minAccuracy: DAILY_VOCAB_MIN_ACCURACY,
        minWords: DAILY_VOCAB_MIN_WORDS,
      },
      dailyTaskCompleted: passed,
      rewardedXp,
      results,
    };
  }

  /**
   * Get vocab stats: tier totals from VocabSeed, mastered count from mastery join.
   * Response shape preserved for FE (vocabulary.jsx:693-694 reads tier1Progress.mastered).
   */
  async getVocabStats(idUser: string) {
    const tier1Total = await this.databaseService.vocabSeed.count({ where: { tier: 1 } });
    const tier1Mastered = await this.databaseService.vocabulary.count({
      where: {
        idUser,
        mastery: { status: ProficiencyLevel.MASTERED },
        sourceSeed: { tier: 1 },
      },
    });

    const tier2Total = await this.databaseService.vocabSeed.count({ where: { tier: 2 } });
    const tier2Mastered = await this.databaseService.vocabulary.count({
      where: {
        idUser,
        mastery: { status: ProficiencyLevel.MASTERED },
        sourceSeed: { tier: 2 },
      },
    });

    return {
      tier1Progress: {
        mastered: tier1Mastered,
        total: tier1Total,
        percentage: tier1Total > 0 ? Math.round((tier1Mastered / tier1Total) * 10000) / 100 : 0,
      },
      tier2Progress: {
        mastered: tier2Mastered,
        total: tier2Total,
        percentage: tier2Total > 0 ? Math.round((tier2Mastered / tier2Total) * 10000) / 100 : 0,
      },
    };
  }

  /**
   * Get random words for practice, excluding mastered.
   */
  async getRandomWords(idUser: string, count: number, mode: string) {
    const masteredIds = (
      await this.databaseService.vocabMastery.findMany({
        where: {
          status: ProficiencyLevel.MASTERED,
          userVocab: { idUser },
        },
        select: { idVocab: true },
      })
    ).map(m => m.idVocab);

    const words = await this.databaseService.vocabulary.findMany({
      where: { idUser, idVocab: { notIn: masteredIds } },
      take: count * 2,
      orderBy: { createdAt: 'desc' },
    });

    const shuffled = shuffle(words).slice(0, count);

    if (mode === 'multiple') {
      for (const word of shuffled) {
        const wrongOptions = await this.databaseService.vocabulary.findMany({
          where: { idVocab: { not: word.idVocab } },
          take: 3,
          orderBy: { createdAt: 'desc' },
        });
        (word as any).options = [word.word, ...wrongOptions.map(w => w.word)].sort(() => Math.random() - 0.5);
      }
    }

    return shuffled;
  }

  /**
   * Submit practice results. Update mastery (simplified SM-2 for binary input).
   */
  async submitPractice(idUser: string, mode: string, answers: any[]) {
    for (const answer of answers) {
      const vocab = await this.databaseService.vocabulary.findUnique({
        where: { idVocab: answer.idVocab },
        include: { mastery: true },
      });

      if (vocab && vocab.mastery) {
        let easinessFactor = vocab.mastery.easinessFactor || 2.5;
        let interval = vocab.mastery.interval || 1;

        if (answer.isCorrect) {
          if (interval === 1) interval = 6;
          else if (interval < 30) interval = Math.round(interval * easinessFactor);
          else interval = Math.round(interval * easinessFactor);
          easinessFactor = Math.max(1.3, easinessFactor + 0.1);
        } else {
          interval = 1;
          easinessFactor = Math.max(1.3, easinessFactor - 0.2);
        }

        let status: ProficiencyLevel = ProficiencyLevel.MEDIUM;
        if (interval > 21) status = ProficiencyLevel.MASTERED;
        else if (interval > 1) status = ProficiencyLevel.STRONG;
        else status = ProficiencyLevel.WEAK;

        await this.databaseService.vocabMastery.update({
          where: { idVocab: vocab.idVocab },
          data: {
            easinessFactor,
            interval,
            timesReviewed: vocab.mastery.timesReviewed + 1,
            status,
          },
        });
      }
    }

    const correct = answers.filter(a => a.isCorrect).length;
    return { summary: { correct, incorrect: answers.length - correct, total: answers.length } };
  }

  /**
   * Get daily session words: due review (user's vocab with mastery.nextReviewAt due) +
   * fill quota with new VocabSeed entries.
   */
  async getDailySessionWords(getDailySessionDto: GetDailySessionDto) {
    const { idUser, quota = 15 } = getDailySessionDto;
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const dueWords = await this.databaseService.vocabulary.findMany({
      where: {
        idUser,
        mastery: {
          OR: [
            { nextReviewAt: { lte: today } },
            { nextReviewAt: null },
          ],
        },
      },
      include: {
        mastery: true,
        sourceSeed: { select: { imageUrl: true } },
      },
      take: quota,
    });

    dueWords.sort((a, b) => {
      const aTime = a.mastery?.nextReviewAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const bTime = b.mastery?.nextReviewAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.createdAt.getTime() - b.createdAt.getTime();
    });

    const dueCount = dueWords.length;

    let newCount = 0;
    let newWords: any[] = [];

    if (dueCount < quota) {
      const slotsNeeded = quota - dueCount;

      const userWordTexts = await this.databaseService.vocabulary.findMany({
        where: { idUser },
        select: { word: true },
      });
      const existingWords = new Set(userWordTexts.map(w => w.word.toLowerCase()));

      // Tier 1+2 preferred (3k general + AWL). Fallback to tier 3 (specialized)
      // when pool empty due to legacy backfill tier mismatch.
      newWords = await this.databaseService.vocabSeed.findMany({
        where: {
          word: { notIn: Array.from(existingWords) },
          tier: { in: [1, 2] },
        },
        take: slotsNeeded * 3,
      });

      if (newWords.length < slotsNeeded * 2) {
        const existingIds = newWords.map((s) => s.idSeed);
        const fallback = await this.databaseService.vocabSeed.findMany({
          where: {
            word: {
              notIn: [
                ...Array.from(existingWords),
                ...newWords.map((s) => s.word.toLowerCase()),
              ],
            },
            idSeed: { notIn: existingIds },
            tier: 3,
          },
          take: (slotsNeeded - newWords.length) * 3,
        });
        newWords = [...newWords, ...fallback];
      }

      newWords = shuffle(newWords).slice(0, slotsNeeded).map(v => ({
        idVocab: v.idSeed,
        word: v.word,
        phonetic: v.phonetic,
        meaning: v.meaning,
        VocabType: v.VocabType,
        example: v.example,
        imageUrl: v.imageUrl ?? null,
        isNew: true,
      }));
      newCount = newWords.length;
    }

    const allWords = [
      ...dueWords.map((w: any) => ({
        ...w,
        imageUrl: w.imageUrl ?? w.sourceSeed?.imageUrl ?? null,
        isNew: false,
      })),
      ...newWords,
    ];
    const dueOnly = allWords.filter(w => !w.isNew);
    const newOnly = allWords.filter(w => w.isNew);

    const result: any[] = [];
    for (let i = 0; i < Math.max(dueOnly.length, newOnly.length); i++) {
      if (i < dueOnly.length) result.push(dueOnly[i]);
      if (i < newOnly.length) result.push(newOnly[i]);
    }

    return {
      words: result.map(v => ({
        idVocab: v.idVocab,
        word: v.word,
        phonetic: v.phonetic,
        meaning: v.meaning,
        VocabType: v.VocabType,
        example: v.example,
        imageUrl: v.imageUrl ?? null,
        isNew: v.isNew,
      })),
      dueCount,
      newCount,
      sessionDate: today.toISOString(),
    };
  }

  /**
   * Save a VocabSeed word to user's collection (clone + mastery).
   * Race-safe via serializable transaction with retry on P2034 (write
   * conflict). Concurrent calls for the same (idUser, vocabId) end up
   * either both seeing the row created by the other, or one retries.
   */
  async saveToCollection(idUser: string, vocabId: string, topicId?: string) {
    // vocabId is VocabSeed.idSeed
    const seed = await this.databaseService.vocabSeed.findUnique({ where: { idSeed: vocabId } });
    if (!seed) throw new BadRequestException('Word not found');

    const MAX_RETRIES = 3;
    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      try {
        return await this.databaseService.$transaction(
          async (tx) => {
            const existing = await tx.vocabulary.findFirst({
              where: { idUser, word: { equals: seed.word, mode: 'insensitive' } },
            });

            if (existing) {
              if (topicId) {
                await tx.vocabulary.update({
                  where: { idVocab: existing.idVocab },
                  data: { idTopic: topicId },
                });
              }
              return { message: 'Word already in collection', idVocab: existing.idVocab };
            }

            const tomorrow = new Date();
            tomorrow.setDate(tomorrow.getDate() + 1);

            const vocab = await tx.vocabulary.create({
              data: {
                idUser,
                word: seed.word,
                meaning: seed.meaning,
                phonetic: seed.phonetic,
                VocabType: seed.VocabType,
                example: seed.example,
                imageUrl: seed.imageUrl ?? null,
                sourceSeedId: seed.idSeed,
                idTopic: topicId || null,
              },
            });
            await tx.vocabMastery.create({
              data: {
                idVocab: vocab.idVocab,
                nextReviewAt: tomorrow,
                status: ProficiencyLevel.UNKNOWN,
              },
            });
            return { message: 'Word saved to collection', idVocab: vocab.idVocab };
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
      } catch (e: any) {
        // P2034 = serialization failure (Postgres SQLSTATE 40001). Retry up to
        // MAX_RETRIES-1 times; final attempt surfaces the error.
        if (e?.code === 'P2034' && attempt < MAX_RETRIES - 1) {
          this.logger.warn(
            `saveToCollection retry ${attempt + 1}/${MAX_RETRIES - 1} for ${idUser}/${vocabId} due to write conflict`,
          );
          continue;
        }
        throw e;
      }
    }
    // Unreachable — the loop either returns or throws.
    throw new BadRequestException('saveToCollection: exceeded retry budget');
  }
}
