import { Test, TestingModule } from '@nestjs/testing';
import { Stage, StudyPlannerService } from './study-planner.service';
import { DatabaseService } from '../../database/database.service';
import { SystemConfigService } from '../system-config/system-config.service';
import { CACHE_MANAGER } from '@nestjs/cache-manager';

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

    // First request: miss → DB + set Redis
    await (service as any).getWeakSkills('user-1', 2);
    expect(mockCache.set).toHaveBeenCalled();

    // Simulate invalidation
    await (service as any).cache.del('weak-skills:user-1:2');

    // New request = new instance (Scope.REQUEST)
    const module2: TestingModule = await Test.createTestingModule({
      providers: [
        StudyPlannerService,
        { provide: DatabaseService, useValue: mockDb },
        { provide: CACHE_MANAGER, useValue: mockCache },
        { provide: SystemConfigService, useValue: {} },
      ],
    }).compile();
    mockDb.userTestResult.findMany.mockClear();
    mockCache.get.mockResolvedValueOnce(null); // Redis cache cleared

    const service2 = await module2.resolve(StudyPlannerService);
    await (service2 as any).getWeakSkills('user-1', 2);
    expect(mockDb.userTestResult.findMany).toHaveBeenCalledTimes(1);
  });
});
describe('Study Planner demo flows', () => {
  const db = {
    user: { update: jest.fn() },
    userStudyPreference: { upsert: jest.fn() },
    userDailyTaskCompletion: { findMany: jest.fn(), upsert: jest.fn() },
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
    cache.del.mockResolvedValue(undefined);
    db.userDailyTaskCompletion.findMany.mockResolvedValue([]);
    service = new StudyPlannerService(
      db as unknown as DatabaseService,
      cache as unknown as import('cache-manager').Cache,
      {} as SystemConfigService,
    );
  });

  afterEach(() => jest.useRealTimers());

  it('rejects missing assessment data before writing targets or preferences', async () => {
    await expect(
      service.calculatePlan({
        idUser: 'learner',
        currentBand: null,
        targetBand: 7,
        daysUntilExam: 30,
      }),
    ).rejects.toThrow('Placement test required');
    expect(db.user.update).not.toHaveBeenCalled();
    expect(db.userStudyPreference.upsert).not.toHaveBeenCalled();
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
    jest.spyOn(service as any, 'getSkillBands').mockResolvedValue({});
    jest
      .spyOn(service as any, 'calculateFourStrandBalance')
      .mockResolvedValue({});
    jest.spyOn(service as any, 'generateDailyTasks').mockResolvedValue([]);
    jest.spyOn(service as any, 'generateWeeklyPlan').mockResolvedValue([]);

    await expect(service.calculatePlan(dto, false)).resolves.toMatchObject({
      targetBand: 7,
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
});
