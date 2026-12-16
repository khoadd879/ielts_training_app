import { BadRequestException, NotFoundException } from '@nestjs/common';
import { UserTestResultService } from './user-test-result.service';

describe('objective attempts', () => {
  const attempt = {
    idTestResult: 'attempt',
    status: 'IN_PROGRESS',
    test: {
      idTest: 'test',
      testType: 'READING',
      parts: [
        {
          questions: [
            { idQuestion: 'single', questionType: 'MULTIPLE_CHOICE', metadata: { correctOptionIndexes: [2] } },
            { idQuestion: 'multiple', questionType: 'MULTIPLE_CHOICE', metadata: { correctOptionIndexes: [0, 2] } },
            { idQuestion: 'heading', questionType: 'MATCHING_HEADING', metadata: { headings: [{ label: 'iv' }], correctHeadingIndex: 0 } },
            { idQuestion: 'summary', questionType: 'SUMMARY_COMPLETION', metadata: { correctAnswers: ['forest'] } },
          ],
        },
      ],
    },
  };
  const answer = (idQuestion: string, selectedIndexes: number[]) => ({
    idQuestion,
    answerType: 'MULTIPLE_CHOICE' as const,
    answerPayload: { selectedIndexes },
  });
  const db = {
    userTestResult: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      updateMany: jest.fn(),
    },
    userAnswer: { deleteMany: jest.fn(), createMany: jest.fn() },
    $transaction: jest.fn(),
  };
  const service = new UserTestResultService(
    db as any, { updateStreak: jest.fn() } as any, {} as any, {} as any,
    { trackQuestionTypePerformance: jest.fn() } as any, {} as any,
    { del: jest.fn() } as any,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    db.$transaction.mockImplementation((callback) => callback(db));
    db.userTestResult.findFirst.mockResolvedValue(attempt);
    db.userTestResult.updateMany.mockResolvedValue({ count: 1 });
    jest.spyOn(service as any, 'calculateXpGained').mockResolvedValue(0);
    jest.spyOn(service as any, 'markDailyTaskComplete').mockResolvedValue(undefined);
  });

  it('returns 404 for a missing or foreign attempt', async () => {
    db.userTestResult.findUnique.mockResolvedValue(null);
    await expect(service.findOne('attempt', 'owner')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.userTestResult.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      where: { idTestResult: 'attempt', idUser: 'owner' },
    }));
  });

  it('rejects questions outside the test and duplicated responses before writing', async () => {
    await expect(service.submitReadingListeningTest('owner', {
      idTestResult: 'attempt', answers: [answer('foreign', [0])],
    })).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.submitReadingListeningTest('owner', {
      idTestResult: 'attempt', answers: [answer('single', [2]), answer('single', [2])],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.userAnswer.deleteMany).not.toHaveBeenCalled();
  });

  it('grades a single and an unordered multi-choice answer', async () => {
    const result = await service.submitReadingListeningTest('owner', {
      idTestResult: 'attempt', answers: [answer('single', [2]), answer('multiple', [2, 0])],
    });
    expect(result.data.totalCorrect).toBe(2);
    expect(db.userTestResult.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { idTestResult: 'attempt', idUser: 'owner', status: 'IN_PROGRESS' },
    }));
  });

  it('accepts legacy matching and completion payloads using the test’s canonical types', async () => {
    const result = await service.submitReadingListeningTest('owner', {
      idTestResult: 'attempt',
      answers: [
        { idQuestion: 'heading', answerType: 'MATCHING_FEATURES', answerPayload: { selectedLabel: 'iv' } },
        { idQuestion: 'summary', answerType: 'SENTENCE_COMPLETION', answerPayload: { answerText: 'forest' } },
      ],
    });
    expect(result.data.totalCorrect).toBe(2);
    expect(db.userAnswer.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ answerType: 'MATCHING_HEADING', isCorrect: true }),
        expect.objectContaining({ answerType: 'SUMMARY_COMPLETION', isCorrect: true }),
      ],
    });
  });

  it('grades legacy MCQ metadata (options + correctAnswers) and fill-in acceptedAnswers', async () => {
    db.userTestResult.findFirst.mockResolvedValueOnce({
      idTestResult: 'legacy-attempt',
      status: 'IN_PROGRESS',
      test: {
        idTest: 'legacy-test',
        testType: 'LISTENING',
        parts: [
          {
            questions: [
              {
                idQuestion: 'legacy-mcq',
                questionType: 'MULTIPLE_CHOICE',
                metadata: {
                  options: ['Cash', 'Bank transfer', 'Credit to the account'],
                  correctAnswers: ['Credit to the account'],
                },
              },
              {
                idQuestion: 'legacy-fill',
                questionType: 'DIAGRAM_LABELING',
                metadata: {
                  acceptedAnswers: ['reception desk'],
                },
              },
            ],
          },
        ],
      },
    });

    const result = await service.submitReadingListeningTest('owner', {
      idTestResult: 'legacy-attempt',
      answers: [
        answer('legacy-mcq', [2]),
        {
          idQuestion: 'legacy-fill',
          answerType: 'DIAGRAM_LABELING',
          answerPayload: { answerText: '  Reception Desk ' },
        },
      ],
    });
    expect(result.data.totalCorrect).toBe(2);
    expect(db.userAnswer.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ idQuestion: 'legacy-mcq', isCorrect: true }),
        expect.objectContaining({ idQuestion: 'legacy-fill', isCorrect: true }),
      ],
    });
  });

  it('leaves persisted answers alone after losing the finalization race', async () => {
    db.userTestResult.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.submitReadingListeningTest('owner', {
      idTestResult: 'attempt', answers: [answer('single', [2])],
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(db.userAnswer.deleteMany).not.toHaveBeenCalled();
  });
});
