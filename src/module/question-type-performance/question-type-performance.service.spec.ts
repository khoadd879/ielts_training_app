import { QuestionTypePerformanceService } from './question-type-performance.service';
import { DatabaseService } from 'src/database/database.service';

describe('QuestionTypePerformanceService', () => {
  const db = {
    questionTypePerformance: {
      findMany: jest.fn(),
      upsert: jest.fn(),
    },
    userWritingSubmission: {
      findMany: jest.fn(),
    },
    userSpeakingSubmission: {
      findMany: jest.fn(),
    },
  };

  let service: QuestionTypePerformanceService;

  beforeEach(() => {
    jest.resetAllMocks();
    service = new QuestionTypePerformanceService(db as unknown as DatabaseService);
  });

  it('groups all 4 skills in getAllQuestionTypePerformance without crashing on WRITING/SPEAKING', async () => {
    db.questionTypePerformance.findMany.mockResolvedValue([
      { skillType: 'READING', questionType: 'MATCHING_HEADING', totalAttempts: 5, correctCount: 2, errorRate: 0.6, lastAttemptAt: new Date() },
      { skillType: 'WRITING', questionType: 'TASK2', totalAttempts: 2, correctCount: 1, errorRate: 0.33, lastAttemptAt: new Date() },
      { skillType: 'SPEAKING', questionType: 'PART2', totalAttempts: 3, correctCount: 2, errorRate: 0.28, lastAttemptAt: new Date() },
    ]);

    const res = await service.getAllQuestionTypePerformance('u1');
    expect(res.data.READING).toHaveLength(1);
    expect(res.data.LISTENING).toHaveLength(0);
    expect(res.data.WRITING).toHaveLength(1);
    expect(res.data.SPEAKING).toHaveLength(1);
  });

  it('computes cumulative average errorRate in trackWriting instead of overwriting with latest score', async () => {
    // First call: submissions in current testResult (Task 2 = 7.2)
    db.userWritingSubmission.findMany
      .mockResolvedValueOnce([
        { aiOverallScore: 7.2, writingTask: { taskType: 'TASK2' } },
      ])
      // Second call: ALL completed Task 2 submissions for user (4.5 + 7.2 => avg 5.85 => errorRate 1 - 5.85/9 = 0.35)
      .mockResolvedValueOnce([
        { aiOverallScore: 4.5, writingTask: { taskType: 'TASK2' } },
        { aiOverallScore: 7.2, writingTask: { taskType: 'TASK2' } },
      ]);

    await service.trackQuestionTypePerformance('u1', 'res-2', 'WRITING');

    expect(db.questionTypePerformance.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        update: expect.objectContaining({
          totalAttempts: 2,
          errorRate: expect.closeTo(1 - 5.85 / 9, 4),
        }),
      }),
    );
  });
});
