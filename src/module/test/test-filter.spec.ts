import { TestService } from './test.service';
import { DatabaseService } from 'src/database/database.service';
import { CloudinaryService } from 'src/cloudinary/cloudinary.service';
import { UsersService } from '../users/users.service';

describe('TestService.findAll — questionType & normalized part filters', () => {
  const db = {
    test: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
    userTestResult: {
      groupBy: jest.fn(),
    },
  };
  let service: TestService;

  beforeEach(() => {
    jest.resetAllMocks();
    db.userTestResult.groupBy.mockResolvedValue([]);
    service = new TestService(
      db as unknown as DatabaseService,
      {} as CloudinaryService,
      {} as UsersService,
      { get: jest.fn(), set: jest.fn(), del: jest.fn() } as any,
    );
  });

  it('normalizes 0-based and 1-based Part.order and filters by part + questionType accurately', async () => {
    db.test.findMany.mockResolvedValue([
      {
        idTest: 't-zero-based',
        title: 'Manual Reading Test',
        testType: 'READING',
        level: 'Mid',
        duration: 3600,
        numberQuestion: 40,
        _count: { userTestResults: 2 },
        parts: [
          { order: 0, questionGroups: [{ questionType: 'TRUE_FALSE_NOT_GIVEN', _count: { questions: 6 } }] },
          { order: 1, questionGroups: [{ questionType: 'MULTIPLE_CHOICE', _count: { questions: 5 } }] },
          { order: 2, questionGroups: [{ questionType: 'MATCHING_HEADING', _count: { questions: 7 } }] },
        ],
        writingTasks: [],
        speakingTasks: [],
      },
      {
        idTest: 't-one-based',
        title: 'PDF Reading Test',
        testType: 'READING',
        level: 'High',
        duration: 3600,
        numberQuestion: 40,
        _count: { userTestResults: 1 },
        parts: [
          { order: 1, questionGroups: [{ questionType: 'MATCHING_HEADING', _count: { questions: 5 } }] },
          { order: 2, questionGroups: [{ questionType: 'SUMMARY_COMPLETION', _count: { questions: 6 } }] },
        ],
        writingTasks: [],
        speakingTasks: [],
      },
    ]);

    const res = await service.findAll({
      page: 1,
      limit: 20,
      skip: 0,
      testType: 'READING' as any,
      part: 3,
      questionType: 'MATCHING_HEADING',
    });

    // Only t-zero-based has MATCHING_HEADING in normalized Part 3 (its order=2 -> partNumber=3)
    expect(res.data).toHaveLength(1);
    expect(res.data[0].idTest).toBe('t-zero-based');
    expect(res.data[0].questionTypes).toEqual([
      'TRUE_FALSE_NOT_GIVEN',
      'MULTIPLE_CHOICE',
      'MATCHING_HEADING',
    ]);
    expect(res.data[0].partSummary[2]).toEqual({
      partNumber: 3,
      questionTypes: ['MATCHING_HEADING'],
      totalQuestions: 7,
    });
    expect((res.data[0] as any).parts).toBeUndefined();
  });

  it('ignores empty question groups (0 questions) when computing questionTypes and partSummary', async () => {
    db.test.findMany.mockResolvedValue([
      {
        idTest: 't-empty-group',
        title: 'Reading With Empty Group',
        testType: 'READING',
        level: 'Low',
        duration: 3600,
        numberQuestion: 6,
        _count: { userTestResults: 0 },
        parts: [
          {
            order: 1,
            questionGroups: [
              { questionType: 'TRUE_FALSE_NOT_GIVEN', _count: { questions: 6 } },
              { questionType: 'MATCHING_HEADING', _count: { questions: 0 } },
            ],
          },
        ],
        writingTasks: [],
        speakingTasks: [],
      },
    ]);
    db.test.count.mockResolvedValue(1);

    const res = await service.findAll({
      page: 1,
      limit: 20,
      skip: 0,
      testType: 'READING' as any,
    });

    expect(res.data[0].questionTypes).toEqual(['TRUE_FALSE_NOT_GIVEN']);
    expect(res.data[0].questionTypeCounts).toEqual({ TRUE_FALSE_NOT_GIVEN: 6 });
    expect(res.data[0].partSummary[0].questionTypes).toEqual(['TRUE_FALSE_NOT_GIVEN']);
  });
});
