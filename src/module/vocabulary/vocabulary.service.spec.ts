import { Test, TestingModule } from '@nestjs/testing';
import { Level, ProficiencyLevel } from '@prisma/client';
import { VocabularyService } from './vocabulary.service';
import { DatabaseService } from '../../database/database.service';
import { RabbitMQService } from '../../rabbitmq/rabbitmq.service';
import { StreakService } from '../streak-service/streak-service.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { ConfigService } from '@nestjs/config';

describe('VocabularyService.suggestPost', () => {
  let service: VocabularyService;
  const mockDb: any = {};
  const mockRabbit: any = { publishVocabSuggest: jest.fn() };
  const mockCache: any = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
  };
  const mockConfig: any = { get: jest.fn().mockReturnValue(null) };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockCache.get.mockReset();
    mockCache.set.mockReset();
    mockCache.get.mockResolvedValue(null);
    mockCache.set.mockResolvedValue(undefined);

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VocabularyService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: RabbitMQService, useValue: mockRabbit },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: ConfigService, useValue: mockConfig },
      ],
    }).compile();
    service = module.get(VocabularyService);
  });

  it('cache hit → return 200 ngay và chuẩn hóa VocabType + level', async () => {
    mockCache.get.mockResolvedValueOnce({
      word: 'hello',
      meaning: 'xin chào',
      loaiTuVung: 'ADJ',
      level: 'B2',
    });
    const result = await service.suggestPost({ word: 'hello' }, { user: { idUser: 'u1' } });
    expect(result.status).toBe(200);
    expect(result.data?.meaning).toBe('xin chào');
    expect(result.data?.VocabType).toBe('ADJECTIVE');
    expect(result.data?.level).toBe('Mid');
    expect(mockRabbit.publishVocabSuggest).not.toHaveBeenCalled();
  });

  it('VocabSeed hit → return 200 ngay với dữ liệu chuẩn mà không cần RabbitMQ', async () => {
    mockCache.get.mockResolvedValueOnce(null);
    mockDb.vocabSeed = {
      findFirst: jest.fn().mockResolvedValueOnce({
        word: 'sustainable',
        phonetic: '/səˈsteɪnəbl/',
        meaning: 'bền vững',
        example: 'Governments must invest in sustainable agriculture.',
        VocabType: 'ADJECTIVE',
        tier: 2,
      }),
    };

    const result = await service.suggestPost({ word: 'sustainable' }, { user: { userId: 'u1' } });
    expect(result.status).toBe(200);
    expect(result.data?.VocabType).toBe('ADJECTIVE');
    expect(result.data?.level).toBe('Mid');
    expect(result.data?.meaning).toBe('bền vững');
    expect(mockRabbit.publishVocabSuggest).not.toHaveBeenCalled();
    delete mockDb.vocabSeed;
  });

  it('cache miss + no in-flight → enqueue + return 202 jobId', async () => {
    mockCache.get.mockResolvedValueOnce(null); // vocab:${word} miss
    mockCache.get.mockResolvedValueOnce(null); // vocab-job-active miss

    const result = await service.suggestPost({ word: 'world' }, { user: { idUser: 'u1' } });
    expect(result.status).toBe(202);
    expect(result.jobId).toBeDefined();
    expect(mockRabbit.publishVocabSuggest).toHaveBeenCalled();
  });

  it('cache miss + in-flight → return 202 với jobId cũ', async () => {
    mockCache.get.mockResolvedValueOnce(null); // vocab miss
    mockCache.get.mockResolvedValueOnce('existing-job-id'); // vocab-job-active hit

    const result = await service.suggestPost({ word: 'foo' }, { user: { idUser: 'u1' } });
    expect(result.status).toBe(202);
    expect(result.jobId).toBe('existing-job-id');
    expect(mockRabbit.publishVocabSuggest).not.toHaveBeenCalled();
  });

  it('GET suggest legacy: cache miss → 410 Gone', async () => {
    mockCache.get.mockResolvedValueOnce(null);
    await expect(service.suggest('freshword')).rejects.toThrow();
  });
});

describe('VocabularyService.completeDailyVocab — true SM-2 & anti-gaming', () => {
  let service: VocabularyService;
  const mockDb: any = {
    vocabulary: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    vocabSeed: {
      findUnique: jest.fn(),
    },
    vocabMastery: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userDailyTaskCompletion: {
      upsert: jest.fn(),
    },
    user: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };
  const mockRabbit: any = { publishVocabSuggest: jest.fn() };
  const mockCache: any = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn(),
  };
  const mockConfig: any = { get: jest.fn().mockReturnValue(null) };
  const mockStreak: any = { updateStreak: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockCache.get.mockResolvedValue(null);
    mockCache.set.mockResolvedValue(undefined);
    mockCache.del.mockResolvedValue(undefined);
    mockStreak.updateStreak.mockResolvedValue(undefined);
    mockDb.vocabulary.update.mockResolvedValue({});
    mockDb.userDailyTaskCompletion.upsert.mockResolvedValue({});
    mockDb.user.findUnique.mockResolvedValue({
      xp: 40,
      level: Level.Low,
      xpToNext: 100,
    });
    mockDb.user.update.mockResolvedValue({});

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        VocabularyService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: RabbitMQService, useValue: mockRabbit },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: ConfigService, useValue: mockConfig },
        { provide: StreakService, useValue: mockStreak },
      ],
    }).compile();
    service = module.get(VocabularyService);
  });

  it('applies true SM-2 (resets reps=0 & status=WEAK on wrong answer) and blocks Study Planner/XP when accuracy < 60%', async () => {
    const answers = [
      { vocabId: 'v1', isCorrect: true },
      { vocabId: 'v2', isCorrect: false },
      { vocabId: 'v3', isCorrect: false },
      { vocabId: 'v4', isCorrect: false },
      { vocabId: 'v5', isCorrect: true },
    ];
    mockDb.vocabulary.findFirst.mockImplementation(({ where }) =>
      Promise.resolve({ idVocab: where.idVocab, idUser: 'u1', word: `word-${where.idVocab}` }),
    );
    mockDb.vocabMastery.findUnique.mockResolvedValue({
      timesReviewed: 3,
      easinessFactor: 2.5,
      interval: 10,
      status: ProficiencyLevel.STRONG,
    });
    mockDb.vocabMastery.update.mockImplementation(({ data }) => Promise.resolve(data));

    const res = await service.completeDailyVocab({ idUser: 'u1', answers });

    expect(res.summary).toMatchObject({
      total: 5,
      correct: 2,
      incorrect: 3,
      accuracy: 40,
      passed: false,
    });
    expect(res.dailyTaskCompleted).toBe(false);
    expect(res.rewardedXp).toBe(0);
    // Wrong answer v2 must reset timesReviewed=0, interval=1, status=WEAK
    expect(mockDb.vocabMastery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { idVocab: 'v2' },
        data: expect.objectContaining({
          timesReviewed: 0,
          interval: 1,
          status: ProficiencyLevel.WEAK,
        }),
      }),
    );
    expect(mockDb.userDailyTaskCompletion.upsert).not.toHaveBeenCalled();
    expect(mockStreak.updateStreak).not.toHaveBeenCalled();
    expect(mockDb.user.update).not.toHaveBeenCalled();
    expect(mockCache.set).toHaveBeenCalledWith(
      expect.stringMatching(/^daily-vocab-attempt:u1:/),
      expect.objectContaining({ attempted: true, accuracy: 40, passed: false }),
      expect.any(Number),
    );
  });

  it('marks Study Planner VOCABULARY complete and awards Streak + XP (once per day) when accuracy >= 60% and total >= 5', async () => {
    const answers = [
      { vocabId: 'v1', isCorrect: true },
      { vocabId: 'v2', isCorrect: true },
      { vocabId: 'v3', isCorrect: true },
      { vocabId: 'v4', isCorrect: true },
      { vocabId: 'v5', isCorrect: false },
    ];
    mockDb.vocabulary.findFirst.mockImplementation(({ where }) =>
      Promise.resolve({ idVocab: where.idVocab, idUser: 'u1', word: `word-${where.idVocab}` }),
    );
    mockDb.vocabMastery.findUnique.mockResolvedValue({
      timesReviewed: 1,
      easinessFactor: 2.5,
      interval: 1,
      status: ProficiencyLevel.MEDIUM,
    });
    mockDb.vocabMastery.update.mockImplementation(({ data }) => Promise.resolve(data));

    const res = await service.completeDailyVocab({ idUser: 'u1', answers });

    expect(res.summary).toMatchObject({
      total: 5,
      correct: 4,
      incorrect: 1,
      accuracy: 80,
      passed: true,
    });
    expect(res.dailyTaskCompleted).toBe(true);
    expect(res.rewardedXp).toBe(20);
    expect(mockDb.userDailyTaskCompletion.upsert).toHaveBeenCalled();
    expect(mockStreak.updateStreak).toHaveBeenCalledWith('u1');
    expect(mockDb.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { idUser: 'u1' },
        data: expect.objectContaining({ xp: 60 }),
      }),
    );

    // Second completion same day: rewardCacheKey hit → no duplicate XP
    jest.clearAllMocks();
    mockCache.get.mockImplementation((key: string) =>
      Promise.resolve(key.startsWith('daily-vocab-rewarded:') ? true : null),
    );
    mockDb.vocabulary.findFirst.mockImplementation(({ where }) =>
      Promise.resolve({ idVocab: where.idVocab, idUser: 'u1', word: `word-${where.idVocab}` }),
    );
    mockDb.vocabMastery.findUnique.mockResolvedValue({
      timesReviewed: 1,
      easinessFactor: 2.5,
      interval: 1,
      status: ProficiencyLevel.MEDIUM,
    });
    mockDb.vocabMastery.update.mockImplementation(({ data }) => Promise.resolve(data));

    const second = await service.completeDailyVocab({ idUser: 'u1', answers });
    expect(second.rewardedXp).toBe(0);
    expect(mockDb.user.update).not.toHaveBeenCalled();
  });
});
