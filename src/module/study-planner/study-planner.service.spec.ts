import { Test, TestingModule } from '@nestjs/testing';
import {
  Stage,
  StudyPlannerService,
  calculateAchievableBand,
  calculateRequiredHours,
  computeEffectiveStudyDays,
  roundToIeltsBand,
} from './study-planner.service';
import { DatabaseService } from '../../database/database.service';
import { SystemConfigService } from '../system-config/system-config.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

describe('StudyPlanner pedagogical math helpers', () => {
  it('rounds band scores using official IELTS half-band rounding', () => {
    expect(roundToIeltsBand(6.125)).toBe(6.0);
    expect(roundToIeltsBand(6.25)).toBe(6.5);
    expect(roundToIeltsBand(6.625)).toBe(6.5);
    expect(roundToIeltsBand(6.75)).toBe(7.0);
  });

  it('excludes Sunday rest days when computing effective study days', () => {
    expect(computeEffectiveStudyDays(7)).toBe(6);
    expect(computeEffectiveStudyDays(14)).toBe(12);
    expect(computeEffectiveStudyDays(30)).toBe(26);
    expect(computeEffectiveStudyDays(1)).toBe(1);
    expect(computeEffectiveStudyDays(0)).toBe(0);
  });

  it('computes piecewise Cambridge GLH with diminishing returns at higher bands', () => {
    // 4.0 -> 5.0: 120h; 5.0 -> 6.0: 180h; 6.0 -> 7.0: 90 + 110 = 200h; 7.0 -> 8.0: 110 + 150 = 260h
    expect(calculateRequiredHours(4.0, 5.0)).toBe(120);
    expect(calculateRequiredHours(5.0, 6.0)).toBe(180);
    expect(calculateRequiredHours(6.0, 7.0)).toBe(200);
    expect(calculateRequiredHours(7.0, 8.0)).toBe(260);
    expect(calculateRequiredHours(7.0, 6.5)).toBe(0);
  });

  it('inverts piecewise GLH consistently in calculateAchievableBand', () => {
    expect(calculateAchievableBand(5.0, 180)).toBe(6.0);
    expect(calculateAchievableBand(6.0, 200)).toBe(7.0);
    expect(calculateAchievableBand(7.0, 260)).toBe(8.0);
    expect(calculateAchievableBand(8.0, 1000)).toBe(9.0);
  });
});

describe('StudyPlannerService.getWeakSkills — cache', () => {
  let service: StudyPlannerService;
  const mockDb = {
    userTestResult: { findMany: jest.fn() },
  };
  const mockCache = {
    get: jest.fn().mockResolvedValue(null),
    set: jest.fn().mockResolvedValue(undefined),
    del: jest.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    mockCache.get.mockResolvedValue(null);
    mockCache.set.mockResolvedValue(undefined);
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudyPlannerService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: SystemConfigService, useValue: {} },
      ],
    }).compile();
    service = await module.resolve(StudyPlannerService);
  });

  it('3 lần liên tiếp trong cùng request → 1 DB call (requestCache)', async () => {
    mockDb.userTestResult.findMany.mockResolvedValueOnce([
      { bandScore: 6.0, test: { testType: 'READING' } },
    ]);

    await (service as any).getWeakSkills('user-1', 2);
    await (service as any).getWeakSkills('user-1', 2);
    await (service as any).getWeakSkills('user-1', 2);

    expect(mockDb.userTestResult.findMany).toHaveBeenCalledTimes(1);
  });

  it('cache miss → gọi DB + set Redis', async () => {
    mockDb.userTestResult.findMany.mockResolvedValueOnce([
      { bandScore: 6.0, test: { testType: 'READING' } },
    ]);

    await (service as any).getWeakSkills('user-1', 2);

    expect(mockDb.userTestResult.findMany).toHaveBeenCalledTimes(1);
    expect(mockCache.set).toHaveBeenCalledWith(
      'weak-skills:user-1:2',
      expect.any(Object),
      60,
    );
  });

  it('cache hit (Redis) → không gọi DB', async () => {
    mockCache.get.mockResolvedValueOnce({ input: ['READING'], output: [] });

    const result = await (service as any).getWeakSkills('user-1', 2);

    expect(mockDb.userTestResult.findMany).not.toHaveBeenCalled();
    expect(result.input).toEqual(['READING']);
  });

  it('sau khi cache.set, gọi cache.del → cache miss ở request mới', async () => {
    mockDb.userTestResult.findMany.mockResolvedValue([
      { bandScore: 6.0, test: { testType: 'READING' } },
      { bandScore: 6.0, test: { testType: 'READING' } },
    ]);

    await (service as any).getWeakSkills('user-1', 2);
    expect(mockCache.set).toHaveBeenCalled();

    await (service as any).cache.del('weak-skills:user-1:2');

    const module2: TestingModule = await Test.createTestingModule({
      providers: [
        StudyPlannerService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: SystemConfigService, useValue: {} },
      ],
    }).compile();
    mockDb.userTestResult.findMany.mockClear();
    mockCache.get.mockResolvedValueOnce(null);

    const service2 = await module2.resolve(StudyPlannerService);
    await (service2 as any).getWeakSkills('user-1', 2);
    expect(mockDb.userTestResult.findMany).toHaveBeenCalledTimes(1);
  });
});

describe('Study Planner demo flows & v3 algorithm', () => {
  const db = {
    user: { update: jest.fn(), findUnique: jest.fn() },
    userTestResult: { findMany: jest.fn() },
    userStudyPreference: { upsert: jest.fn(), findUnique: jest.fn() },
    userDailyTaskCompletion: {
      findMany: jest.fn(),
      upsert: jest.fn(),
      count: jest.fn(),
    },
    userGrammarProficiency: { findMany: jest.fn(), groupBy: jest.fn() },
    grammar: { findFirst: jest.fn() },
    vocabMastery: { groupBy: jest.fn() },
    userWritingSubmission: { findMany: jest.fn() },
    userSpeakingSubmission: { findMany: jest.fn() },
    questionTypePerformance: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  const cache = {
    get: jest.fn(),
    set: jest.fn(),
    del: jest.fn().mockResolvedValue(undefined),
  };
  let service: StudyPlannerService;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.resetAllMocks();
    cache.get.mockResolvedValue(null);
    cache.set.mockResolvedValue(undefined);
    cache.del.mockResolvedValue(undefined);
    db.userTestResult.findMany.mockResolvedValue([]);
    db.userDailyTaskCompletion.findMany.mockResolvedValue([]);
    db.userDailyTaskCompletion.count.mockResolvedValue(0);
    db.userGrammarProficiency.findMany.mockResolvedValue([]);
    db.userGrammarProficiency.groupBy.mockResolvedValue([]);
    db.vocabMastery.groupBy.mockResolvedValue([]);
    db.grammar.findFirst.mockResolvedValue(null);
    db.userWritingSubmission.findMany.mockResolvedValue([]);
    db.userSpeakingSubmission.findMany.mockResolvedValue([]);
    db.questionTypePerformance.findMany.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([]);
    db.userStudyPreference.findUnique.mockResolvedValue(null);
    service = new StudyPlannerService(
      db as unknown as DatabaseService,
      cache as unknown as import('cache-manager').Cache,
      {} as SystemConfigService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('rejects missing assessment data (even if client spoofs currentBand) before writing', async () => {
    db.userTestResult.findMany.mockResolvedValue([]);
    await expect(
      service.calculatePlan({
        idUser: 'learner',
        currentBand: 7.5, // client spoof attempt — DB has 0 results
        targetBand: 8,
        daysUntilExam: 30,
      }),
    ).rejects.toThrow('Placement test required');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userStudyPreference.upsert).not.toHaveBeenCalled();
  });

  it('aggregates currentBand by 4 skills (IELTS standard) and ignores client-supplied currentBand', async () => {
    // 10 Reading tests at 7.0 + 1 Writing test at 4.0 -> IELTS 2-skill mean = (7.0 + 4.0)/2 = 5.5 (NOT 6.7)
    db.userTestResult.findMany.mockResolvedValue([
      ...Array.from({ length: 10 }, () => ({
        bandScore: 7.0,
        test: { testType: 'READING' },
      })),
      { bandScore: 4.0, test: { testType: 'WRITING' } },
    ]);
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 5.5,
      stage: Stage.SKILL_BUILDING,
      vocabStats: { totalWords: 0, mastered: 0, learning: 0, new: 0 },
      grammarStats: { total: 0, strong: 0, medium: 0, weak: 0, unknown: 0 },
      completionRate: 0,
      readinessScore: 25,
    });
    jest.spyOn(service, 'calculateStageProgress').mockResolvedValue({
      currentStage: Stage.SKILL_BUILDING,
      weeksInStage: 0,
      stageProgressPercent: 0,
      readinessScore: 25,
      nextMilestone: null,
    });

    const plan = await service.calculatePlan(
      {
        idUser: 'learner',
        currentBand: 8.5, // spoofed
        targetBand: 6.5,
        daysUntilExam: 120,
        studyMinutesPerDay: 120,
      },
      false,
    );

    expect(plan.currentBand).toBe(5.5);
    expect(plan.recommendations.length).toBeGreaterThan(0);
  });

  it('surfaces a failed save and keeps read-only plan calculation free of writes', async () => {
    const dto = {
      idUser: 'learner',
      currentBand: 6,
      targetBand: 7,
      daysUntilExam: 30,
    };
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      stage: Stage.FOUNDATION,
    } as Awaited<ReturnType<StudyPlannerService['calculateUserProficiency']>>);
    jest.spyOn(service, 'calculateStageProgress').mockResolvedValue({
      nextMilestone: null,
    } as Awaited<ReturnType<StudyPlannerService['calculateStageProgress']>>);
    jest
      .spyOn(service as any, 'getSkillBands')
      .mockResolvedValue({ READING: [6], LISTENING: [], WRITING: [], SPEAKING: [] });
    jest
      .spyOn(service as any, 'calculateFourStrandBalance')
      .mockResolvedValue({ input: 40, output: 35, language: 25, fluency: 20 });
    jest.spyOn(service as any, 'generateDailyTasks').mockResolvedValue([]);
    jest.spyOn(service as any, 'generateWeeklyPlan').mockResolvedValue([]);

    await expect(service.calculatePlan(dto, false)).resolves.toMatchObject({
      targetBand: 7,
      currentBand: 6,
    });
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userStudyPreference.upsert).not.toHaveBeenCalled();

    db.$transaction.mockRejectedValueOnce(new Error('database unavailable'));
    await expect(service.calculatePlan(dto)).rejects.toThrow(
      'database unavailable',
    );
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(cache.del).not.toHaveBeenCalled();
  });

  it('allocates positive Nation Four Strands summing exactly to dailyMinutes (never 0 or -1 fluency)', async () => {
    for (const dailyMinutes of [60, 90, 120, 180, 240]) {
      for (const stage of Object.values(Stage)) {
        const balance = await (service as any).calculateFourStrandBalance(
          dailyMinutes,
          stage,
          { READING: [5.0], LISTENING: [6.5], WRITING: [5.5], SPEAKING: [6.0] },
        );
        expect(balance.input).toBeGreaterThan(0);
        expect(balance.output).toBeGreaterThan(0);
        expect(balance.language).toBeGreaterThan(0);
        expect(balance.fluency).toBeGreaterThanOrEqual(10);
        expect(
          balance.input + balance.output + balance.language + balance.fluency,
        ).toBe(dailyMinutes);
      }
    }
  });

  it('generates full dailyMinutes of non-colliding tasks on every study day including Wednesday for empty users', async () => {
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 5.5,
      stage: Stage.SKILL_BUILDING,
      vocabStats: { totalWords: 0, mastered: 0, learning: 0, new: 0 },
      grammarStats: { total: 0, strong: 0, medium: 0, weak: 0, unknown: 0 },
      completionRate: 0,
      readinessScore: 20,
    });

    const dailyMinutes = 180;
    const balance = await (service as any).calculateFourStrandBalance(
      dailyMinutes,
      Stage.SKILL_BUILDING,
      { READING: [5.0], LISTENING: [6.0], WRITING: [5.5], SPEAKING: [6.0] },
    );

    for (let dayIndex = 0; dayIndex < 6; dayIndex++) {
      const tasks = await (service as any).generateDailyTasks(
        'learner',
        Stage.SKILL_BUILDING,
        'Rèn đọc',
        dailyMinutes,
        dayIndex,
        { fourStrandBalance: balance, missingSkills: [] },
      );

      expect(tasks.length).toBeGreaterThanOrEqual(4);
      // Distinct taskType per day (no UserDailyTaskCompletion collision)
      const types = tasks.map((t: any) => t.type);
      expect(new Set(types).size).toBe(types.length);
      // Total minutes matches dailyMinutes exactly
      const sumMinutes = tasks.reduce(
        (s: number, t: any) => s + t.estimatedMinutes,
        0,
      );
      expect(sumMinutes).toBe(dailyMinutes);
      // No /doTest broken routes
      for (const task of tasks) {
        expect(task.route).not.toBe('/doTest');
      }
    }

    // Sunday = rest day
    const sundayTasks = await (service as any).generateDailyTasks(
      'learner',
      Stage.SKILL_BUILDING,
      'Rèn đọc',
      dailyMinutes,
      6,
      { fourStrandBalance: balance, missingSkills: [] },
    );
    expect(sundayTasks).toEqual([]);
  });

  it('targets weakest Part and QuestionType in generated daily tasks with /test routeParams', async () => {
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 5.5,
      stage: Stage.SKILL_BUILDING,
      vocabStats: { totalWords: 20, mastered: 5, learning: 10, new: 5 },
      grammarStats: { total: 5, strong: 1, medium: 2, weak: 2, unknown: 0 },
      completionRate: 0.5,
      readinessScore: 40,
    });
    jest
      .spyOn(service as any, 'getWeakSkills')
      .mockResolvedValue({ input: ['READING', 'LISTENING'], output: ['WRITING', 'SPEAKING'] });

    const diagnostics = {
      partPerformance: {
        READING: [
          { skill: 'READING' as const, partNumber: 1, label: 'Passage 1', key: 'PART1', totalAttempts: 10, correctCount: 9, accuracy: 90, status: 'strong' as const },
          { skill: 'READING' as const, partNumber: 2, label: 'Passage 2', key: 'PART2', totalAttempts: 10, correctCount: 7, accuracy: 70, status: 'medium' as const },
          { skill: 'READING' as const, partNumber: 3, label: 'Passage 3', key: 'PART3', totalAttempts: 10, correctCount: 4, accuracy: 40, status: 'weak' as const },
        ],
        LISTENING: [],
        WRITING: [
          { skill: 'WRITING' as const, partNumber: 1, label: 'Task 1', key: 'TASK1', totalAttempts: 2, avgBand: 6.5, status: 'medium' as const },
          { skill: 'WRITING' as const, partNumber: 2, label: 'Task 2', key: 'TASK2', totalAttempts: 2, avgBand: 5.0, status: 'weak' as const },
        ],
        SPEAKING: [],
      },
      weakQuestionTypes: [
        { skill: 'READING' as const, questionType: 'MATCHING_HEADING', totalAttempts: 8, accuracy: 38, errorRate: 0.62 },
      ],
    };

    const balance = { input: 36, output: 36, language: 24, fluency: 24 };
    const tasks = await (service as any).generateDailyTasks(
      'learner',
      Stage.SKILL_BUILDING,
      'Rèn đọc',
      120,
      0,
      { fourStrandBalance: balance, missingSkills: [], diagnostics },
    );

    const readingTask = tasks.find((t: any) => t.type === 'READING');
    expect(readingTask).toBeDefined();
    expect(readingTask.route).toBe('/test');
    expect(readingTask.routeParams).toEqual({
      skill: 'reading',
      questionType: 'MATCHING_HEADING',
    });
    expect(readingTask.routeParams.part).toBeUndefined();
    expect(readingTask.routeParams.focusPart).toBeUndefined();
    expect(readingTask.name).not.toContain('Passage');
    expect(readingTask.name).toContain('Chú ý');
    expect(readingTask.name).toContain('Matching Headings');

    const writingTask = tasks.find((t: any) => t.type === 'WRITING');
    expect(writingTask.routeParams).toEqual({
      skill: 'writing',
      questionType: 'TASK2',
      focusPart: 2,
    });
    expect(writingTask.routeParams.part).toBeUndefined();
    expect(writingTask.name).toContain('Chú ý');
  });

  it('recommends unattempted standard tests, routes grammar to /grammar/:id, and diversifies fluency into error review & Cloze topics', async () => {
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 5.5,
      stage: Stage.SKILL_BUILDING,
      vocabStats: { totalWords: 20, mastered: 5, learning: 10, new: 5 },
      grammarStats: { total: 5, strong: 1, medium: 2, weak: 2, unknown: 0 },
      completionRate: 0.5,
      readinessScore: 40,
    });
    jest
      .spyOn(service as any, 'getWeakSkills')
      .mockResolvedValue({ input: ['READING', 'LISTENING'], output: ['WRITING', 'SPEAKING'] });
    jest.spyOn(service as any, 'getGrammarWeakAreas').mockResolvedValue([
      { idGrammar: 'gram-1', title: 'Relative Clauses', explanation: 'Use who/which/that cleanly' },
    ]);

    (db as any).test = {
      findMany: jest.fn().mockResolvedValue([
        {
          idTest: 't-junk',
          title: '123123',
          testType: 'READING',
          parts: [{ questionGroups: [{ questionType: 'MATCHING_HEADING', _count: { questions: 4 } }] }],
          writingTasks: [],
          speakingTasks: [],
        },
        {
          idTest: 't-read-done',
          title: 'IELTS Academic Reading Standard Test 1',
          testType: 'READING',
          parts: [{ questionGroups: [{ questionType: 'MATCHING_HEADING', _count: { questions: 40 } }] }],
          writingTasks: [],
          speakingTasks: [],
        },
        {
          idTest: 't-read-new',
          title: 'IELTS Academic Reading Standard Test 2',
          testType: 'READING',
          parts: [{ questionGroups: [{ questionType: 'MATCHING_HEADING', _count: { questions: 40 } }] }],
          writingTasks: [],
          speakingTasks: [],
        },
      ]),
    };
    db.userTestResult.findMany.mockResolvedValue([
      {
        idTestResult: 'res-low',
        idTest: 't-read-done',
        bandScore: 4.5,
        finishedAt: new Date('2026-12-18T10:00:00Z'),
        test: { title: 'IELTS Academic Reading Standard Test 1', testType: 'READING' },
      },
    ]);
    (db as any).topic = {
      findMany: jest.fn().mockResolvedValue([
        { idTopic: 'topic-env', nameTopic: 'Environment & Climate' },
      ]),
    };

    const diagnostics = {
      partPerformance: { READING: [], LISTENING: [], WRITING: [], SPEAKING: [] },
      weakQuestionTypes: [
        { skill: 'READING' as const, questionType: 'MATCHING_HEADING', totalAttempts: 8, accuracy: 38, errorRate: 0.62 },
      ],
    };
    const balance = { input: 36, output: 36, language: 30, fluency: 18 };

    // Even study day (Mon, dayIndex=0): fluency picks past test error review
    const monTasks = await (service as any).generateDailyTasks(
      'learner',
      Stage.SKILL_BUILDING,
      'Rèn đọc',
      120,
      0,
      { fourStrandBalance: balance, missingSkills: [], diagnostics },
    );

    const readingTask = monTasks.find((t: any) => t.type === 'READING');
    expect(readingTask.routeParams.recommendedTestId).toBe('t-read-new');
    expect(readingTask.description).toContain('IELTS Academic Reading Standard Test 2');

    const grammarTask = monTasks.find((t: any) => t.type === 'GRAMMAR');
    expect(grammarTask.route).toBe('/grammar/gram-1');

    const monFluency = monTasks.find((t: any) => t.strand === 'fluency');
    expect(monFluency.route).toBe('/test/review/res-low');
    expect(monFluency.name).toContain('Xem lại lỗi sai');

    // Odd study day (Tue, dayIndex=1): fluency alternates to Cloze topic practice
    const tueTasks = await (service as any).generateDailyTasks(
      'learner',
      Stage.SKILL_BUILDING,
      'Rèn đọc',
      120,
      1,
      { fourStrandBalance: balance, missingSkills: [], diagnostics },
    );
    const tueFluency = tueTasks.find((t: any) => t.strand === 'fluency');
    expect(tueFluency.route).toBe('/vocab-daily/topic/topic-env');
    expect(tueFluency.name).toContain('Environment & Climate');
  });

  it('calculates completionRate against actual scheduled tasks (excluding Sundays) so learners can advance Stage', async () => {
    // 2026-12-06 is Sunday; stage started 2026-12-03 (Thu) -> Thu, Fri, Sat = 3 study days * 4 tasks = 12 tasks
    jest.setSystemTime(new Date('2026-12-06T15:00:00+07:00'));
    db.userStudyPreference.findUnique.mockResolvedValue({
      stageStartDate: new Date('2026-12-03T00:00:00Z'),
      dailyMinutesAvailable: 120,
    });
    db.userDailyTaskCompletion.count.mockResolvedValue(10);

    const rate = await (service as any).calculateCompletionRate('learner', 2);
    expect(rate).toBeCloseTo(10 / 12, 3);
    expect(rate).toBeGreaterThanOrEqual(0.75);
  });

  it('invalidates plan and weekly caches on updateStudyPreference', async () => {
    await service.updateStudyPreference('learner', 150);
    expect(cache.del).toHaveBeenCalledWith('study-plan:learner:6');
    expect(cache.del).toHaveBeenCalledWith('weekly:learner:0');
    expect(cache.del).toHaveBeenCalledWith('part-perf:learner');
  });

  it('aggregates per-Part performance across R/L/W/S with cold-start threshold', async () => {
    db.$queryRaw.mockResolvedValue([
      { skillType: 'READING', partNumber: 1, totalAttempts: 10, correctCount: 8 },
      { skillType: 'READING', partNumber: 2, totalAttempts: 2, correctCount: 0 }, // < 3 -> insufficient
      { skillType: 'READING', partNumber: 3, totalAttempts: 6, correctCount: 2 }, // 33% -> weak
    ]);
    db.userWritingSubmission.findMany.mockResolvedValue([
      { aiOverallScore: 6.5, writingTask: { taskType: 'TASK1' } },
      { aiOverallScore: 5.0, writingTask: { taskType: 'TASK2' } },
    ]);
    db.userSpeakingSubmission.findMany.mockResolvedValue([
      { aiOverallScore: 7.0, speakingTask: { part: 'PART1' } },
    ]);

    const { partPerformance } = await service.getPartAndTypePerformance('learner');
    expect(partPerformance.READING[0]).toMatchObject({ partNumber: 1, accuracy: 80, status: 'strong' });
    expect(partPerformance.READING[1]).toMatchObject({ partNumber: 2, accuracy: 0, status: 'insufficient' });
    expect(partPerformance.READING[2]).toMatchObject({ partNumber: 3, accuracy: 33, status: 'weak' });
    expect(partPerformance.WRITING[0]).toMatchObject({ key: 'TASK1', avgBand: 6.5, status: 'medium' });
    expect(partPerformance.WRITING[1]).toMatchObject({ key: 'TASK2', avgBand: 5.0, status: 'weak' });
    expect(partPerformance.SPEAKING[0]).toMatchObject({ key: 'PART1', avgBand: 7.0, status: 'strong' });
    expect(partPerformance.SPEAKING[1]).toMatchObject({ key: 'PART2', avgBand: null, status: 'insufficient' });
  });

  it('browses Monday through Sunday, keeps the current Sunday in its week and includes completions', async () => {
    jest.setSystemTime(new Date('2026-12-06T15:00:00+07:00'));
    db.userDailyTaskCompletion.findMany.mockResolvedValue([
      { date: new Date('2026-11-30T00:00:00Z'), taskType: 'READING' },
    ]);
    const generate = jest
      .spyOn(service as any, 'generateDailyTasks')
      .mockResolvedValue([
        { id: 'reading', type: 'READING', completed: false },
      ]);
    const week = await (service as any).generateWeeklyPlan(
      'learner',
      90,
      Stage.FOUNDATION,
    );
    expect(
      week.map(({ date, dayName, isRestDay }) => [date, dayName, isRestDay]),
    ).toEqual([
      ['2026-11-30', 'T2', false],
      ['2026-12-01', 'T3', false],
      ['2026-12-02', 'T4', false],
      ['2026-12-03', 'T5', false],
      ['2026-12-04', 'T6', false],
      ['2026-12-05', 'T7', false],
      ['2026-12-06', 'CN', true],
    ]);
    expect(week[0].tasks[0].completed).toBe(true);
    expect(week[6].tasks).toEqual([]);
    expect(generate.mock.calls.map((call) => call[4])).toEqual([
      0, 1, 2, 3, 4, 5,
    ]);
  });

  it('reads the new Vietnam study day after midnight even on a UTC backend', async () => {
    jest.setSystemTime(new Date('2026-12-05T17:15:00Z'));
    const completion = await service.getDailyCompletion('learner');
    expect(completion.date).toBe('2026-12-06');
    expect(db.userDailyTaskCompletion.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          idUser: 'learner',
          date: new Date('2026-12-06T00:00:00Z'),
          completed: true,
        },
      }),
    );
  });

  it('uses the same day for marking and unmarking manual completions', async () => {
    jest.setSystemTime(new Date('2026-12-06T17:15:00Z'));
    jest
      .spyOn(service as any, 'checkAndTransitionStage')
      .mockResolvedValue(undefined);
    const key = {
      idUser: 'learner',
      idStudyPlan: 'current-plan',
      taskType: 'READING',
      date: new Date('2026-12-07T00:00:00Z'),
    };
    await service.completeTask('learner', 'current-plan', 'reading', {
      taskType: 'READING',
      completed: true,
    });
    await service.completeTask('learner', 'current-plan', 'reading', {
      taskType: 'READING',
      completed: false,
    });
    expect(db.userDailyTaskCompletion.upsert).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        where: { idUser_idStudyPlan_taskType_date: key },
        update: { completed: true, completedAt: expect.any(Date) },
      }),
    );
    expect(db.userDailyTaskCompletion.upsert).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        where: { idUser_idStudyPlan_taskType_date: key },
        update: { completed: false, completedAt: null },
      }),
    );
    expect(cache.del).toHaveBeenCalledWith('weekly:learner:0');
  });

  it('rejects invalid dates without querying the completion table', async () => {
    await expect(
      service.getDailyCompletion('learner', '2026-02-30'),
    ).rejects.toThrow('valid date');
    expect(db.userDailyTaskCompletion.findMany).not.toHaveBeenCalled();
  });

  it('builds 5-signal personalization: 4-criterion diagnostics, SM-2 queue, 4-2 band-gap split, pacing & cognitive interleaving', async () => {
    jest.setSystemTime(new Date('2026-12-19T08:00:00Z'));
    db.userWritingSubmission.findMany.mockResolvedValue([
      {
        aiDetailedFeedback: {
          taskAchievement: { score: 6.5 },
          coherenceAndCohesion: { score: 6.0 },
          lexicalResource: { score: 6.0 },
          grammaticalRangeAndAccuracy: { score: 5.0 },
        },
      },
    ]);
    db.userSpeakingSubmission.findMany.mockResolvedValue([
      {
        aiDetailedFeedback: {
          fluencyAndCoherence: { score: 6.0 },
          lexicalResource: { score: 6.0 },
          grammaticalRangeAndAccuracy: { score: 5.5 },
          pronunciation: { score: 4.5 },
        },
      },
    ]);
    (db.vocabMastery as any).count = jest
      .fn()
      .mockResolvedValueOnce(14) // dueVocabCount
      .mockResolvedValueOnce(6); // strugglingVocabCount
    (db as any).userGrammarExerciseSR = {
      count: jest.fn().mockResolvedValue(5),
    };
    db.userDailyTaskCompletion.findMany.mockResolvedValue([
      { date: new Date('2026-12-18T00:00:00Z'), taskType: 'READING' },
      { date: new Date('2026-12-18T00:00:00Z'), taskType: 'VOCABULARY' },
    ]);
    (db.userDailyTaskCompletion as any).findFirst = jest
      .fn()
      .mockResolvedValue({ id: 'comp-1' });

    const personalization = await (service as any).buildPersonalizationProfile({
      userId: 'learner',
      targetBand: 7.0,
      daysUntilExam: 60,
      dailyMinutes: 120,
      // Reading 7.0 vs Listening 5.0 (gap 2.0 >= 1.5 -> Listening 4 days, Reading 2 days)
      // Writing 6.5 vs Speaking 4.5 (gap 2.0 >= 1.5 -> Speaking 4 days, Writing 2 days)
      skillBands: {
        READING: [7.0],
        LISTENING: [5.0],
        WRITING: [6.5],
        SPEAKING: [4.5],
      },
      missingSkills: [],
      diagnostics: {
        partPerformance: { READING: [], LISTENING: [], WRITING: [], SPEAKING: [] },
        weakQuestionTypes: [],
      },
    });

    // 1. 4-criterion diagnostics
    expect(personalization.criterionWeaknesses.WRITING.weakest).toMatchObject({
      key: 'grammaticalRangeAndAccuracy',
      avgScore: 5.0,
    });
    expect(personalization.criterionWeaknesses.SPEAKING.weakest).toMatchObject({
      key: 'pronunciation',
      avgScore: 4.5,
    });

    // 2. Live SM-2 queue
    expect(personalization.sm2Queue).toEqual({
      dueVocabCount: 14,
      strugglingVocabCount: 6,
      dueGrammarCount: 5,
    });

    // 3. Band-Gap 4-2 weekly split
    expect(personalization.weeklySplit.input).toEqual({
      primarySkill: 'LISTENING',
      primaryDays: 4,
      secondarySkill: 'READING',
      secondaryDays: 2,
      isFocused: true,
    });
    expect(personalization.weeklySplit.output).toEqual({
      primarySkill: 'SPEAKING',
      primaryDays: 4,
      secondarySkill: 'WRITING',
      secondaryDays: 2,
      isFocused: true,
    });

    // 4. 7-day pacing (2/24 = 8% < 40% -> recovery)
    expect(personalization.pacing.mode).toBe('recovery');
    expect(personalization.pacing.recentAdherencePercent).toBeLessThan(40);
    expect(personalization.focusSummary).toContain('4 buổi/tuần');
    expect(personalization.owlTip.length).toBeGreaterThan(20);

    // 5. Verify 4-2 scheduling across Mon..Sat + Cognitive Load Interleaving + SM-2 & cross-skill injection
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 5.5,
      stage: Stage.SKILL_BUILDING,
      vocabStats: { totalWords: 20, mastered: 5, learning: 10, new: 5 },
      grammarStats: { total: 5, strong: 1, medium: 2, weak: 2, unknown: 0 },
      completionRate: 0.2,
      readinessScore: 30,
    });
    jest
      .spyOn(service as any, 'getWeakSkills')
      .mockResolvedValue({ input: ['LISTENING', 'READING'], output: ['SPEAKING', 'WRITING'] });

    const balance = { input: 36, output: 36, language: 30, fluency: 18 };
    const inputByDay: string[] = [];
    const outputByDay: string[] = [];
    for (let d = 0; d < 6; d++) {
      const tasks = await (service as any).generateDailyTasks(
        'learner',
        Stage.SKILL_BUILDING,
        'Rèn kỹ năng',
        120,
        d,
        { fourStrandBalance: balance, missingSkills: [], personalization },
      );
      inputByDay.push(tasks.find((t: any) => t.strand === 'input').type);
      outputByDay.push(tasks.find((t: any) => t.strand === 'output').type);

      // Cognitive Load Interleaving: input -> vocab -> output -> grammar -> fluency
      expect(tasks.map((t: any) => t.strand)).toEqual([
        'input',
        'language',
        'output',
        'language',
        'fluency',
      ]);
      expect(tasks[1].type).toBe('VOCABULARY');
      expect(tasks[3].type).toBe('GRAMMAR');
      if (d === 0) {
        expect(tasks[1].name).toContain('14 từ vựng đến hạn');
        expect(tasks[1].description).toContain('6 từ hay quên');
        expect(tasks[2].description).toContain('Phát âm & Ngữ điệu');
        expect(tasks[3].description).toContain('5 câu bài tập đến hạn');
        expect(tasks[3].reason).toContain('Viết');
      }
    }

    // 4 days Listening (Mon,Tue,Thu,Fri), 2 days Reading (Wed,Sat)
    expect(inputByDay.filter((s) => s === 'LISTENING').length).toBe(4);
    expect(inputByDay.filter((s) => s === 'READING').length).toBe(2);
    expect(outputByDay.filter((s) => s === 'SPEAKING').length).toBe(4);
    expect(outputByDay.filter((s) => s === 'WRITING').length).toBe(2);
  });

  it('switches vocab task to learning new words when SM-2 due queue is 0 and prioritizes High/Great tests in accelerated mode', async () => {
    jest.spyOn(service, 'calculateUserProficiency').mockResolvedValue({
      avgBand: 6.5,
      stage: Stage.INTEGRATION,
      vocabStats: { totalWords: 50, mastered: 40, learning: 10, new: 0 },
      grammarStats: { total: 10, strong: 8, medium: 2, weak: 0, unknown: 0 },
      completionRate: 0.9,
      readinessScore: 80,
    });
    jest
      .spyOn(service as any, 'getWeakSkills')
      .mockResolvedValue({ input: ['READING', 'LISTENING'], output: ['WRITING', 'SPEAKING'] });

    (db as any).test = {
      findMany: jest.fn().mockResolvedValue([
        {
          idTest: 't-mid',
          title: 'IELTS Academic Reading Standard Test 1',
          testType: 'READING',
          level: 'Mid',
          parts: [{ questionGroups: [{ questionType: 'TRUE_FALSE_NOT_GIVEN', _count: { questions: 40 } }] }],
          writingTasks: [],
          speakingTasks: [],
        },
        {
          idTest: 't-high',
          title: 'IELTS Academic Reading Standard Test 2',
          testType: 'READING',
          level: 'High',
          parts: [{ questionGroups: [{ questionType: 'TRUE_FALSE_NOT_GIVEN', _count: { questions: 40 } }] }],
          writingTasks: [],
          speakingTasks: [],
        },
      ]),
    };

    const personalization = {
      criterionWeaknesses: {
        WRITING: { criteria: [], weakest: null },
        SPEAKING: { criteria: [], weakest: null },
      },
      sm2Queue: { dueVocabCount: 0, strugglingVocabCount: 0, dueGrammarCount: 0 },
      pacing: {
        recentAdherencePercent: 92,
        completedLast7Days: 22,
        mode: 'accelerated' as const,
        label: 'Phong độ tăng tốc',
        advice: 'Tốt',
      },
      weeklySplit: {
        input: { primarySkill: 'READING' as const, primaryDays: 3, secondarySkill: 'LISTENING' as const, secondaryDays: 3, isFocused: false },
        output: { primarySkill: 'WRITING' as const, primaryDays: 3, secondarySkill: 'SPEAKING' as const, secondaryDays: 3, isFocused: false },
      },
      focusSummary: 'Cân bằng',
      owlTip: 'Tiếp tục phát huy',
    };

    const tasks = await (service as any).generateDailyTasks(
      'learner',
      Stage.INTEGRATION,
      'Tích hợp',
      120,
      0,
      {
        fourStrandBalance: { input: 36, output: 36, language: 30, fluency: 18 },
        missingSkills: [],
        personalization,
      },
    );

    const readingTask = tasks.find((t: any) => t.type === 'READING');
    expect(readingTask.routeParams.recommendedTestId).toBe('t-high');

    const vocabTask = tasks.find((t: any) => t.type === 'VOCABULARY');
    expect(vocabTask.name).toContain('Học 10 từ vựng mới');
    expect(vocabTask.routeParams.mode).toBe('learn');
  });

  it('keeps today GRAMMAR task pinned to the completed lesson instead of swapping to another topic', async () => {
    const completedTopic = {
      idGrammar: 'conditionals',
      title: 'Conditionals',
      explanation: 'Conditionals explanation',
      level: 'Low',
    };
    const otherWeakTopic = {
      idGrammar: 'tenses',
      title: 'Verb Tenses',
      explanation: 'Verb tenses explanation',
      level: 'Low',
    };

    cache.get.mockResolvedValueOnce('conditionals');
    (db.grammar as any).findUnique = jest.fn().mockResolvedValueOnce(completedTopic);
    db.userGrammarProficiency.findMany.mockResolvedValue([
      { grammar: otherWeakTopic },
    ]);

    const resolvedToday = await (service as any).resolveGrammarForDay('learner', 2, true);
    expect(resolvedToday.idGrammar).toBe('conditionals');

    // Even when cache is empty, fallback to today's practiced grammar in Postgres keeps it stable
    cache.get.mockResolvedValueOnce(null);
    (db as any).userGrammarExerciseResult = {
      findFirst: jest.fn().mockResolvedValueOnce({
        exercise: { grammar: completedTopic },
      }),
    };
    const resolvedFromDb = await (service as any).resolveGrammarForDay('learner', 2, true);
    expect(resolvedFromDb.idGrammar).toBe('conditionals');
    expect(cache.set).toHaveBeenCalledWith(
      expect.stringMatching(/^grammar-daily-pinned:learner:/),
      'conditionals',
      expect.any(Number),
    );
  });
});
