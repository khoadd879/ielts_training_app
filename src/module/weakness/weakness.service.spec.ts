import { WeaknessService } from './weakness.service';
import { DatabaseService } from 'src/database/database.service';

describe('WeaknessService.getWeaknessOverview', () => {
  const createMockDb = () => ({
    user: { findUnique: jest.fn() },
    userTestResult: { findMany: jest.fn() },
    $queryRaw: jest.fn(),
    userWritingSubmission: { findMany: jest.fn() },
    userSpeakingSubmission: { findMany: jest.fn() },
    questionTypePerformance: { findMany: jest.fn() },
    userGrammarViolation: { findMany: jest.fn() },
    userGrammarProficiency: { findMany: jest.fn() },
    vocabulary: { findMany: jest.fn() },
  });

  it('returns clean empty structure for a new user with no history', async () => {
    const db = createMockDb();
    db.user.findUnique.mockResolvedValue({ targetBandScore: 7.0, targetExamDate: null });
    db.userTestResult.findMany.mockResolvedValue([]);
    db.$queryRaw.mockResolvedValue([]);
    db.userWritingSubmission.findMany.mockResolvedValue([]);
    db.userSpeakingSubmission.findMany.mockResolvedValue([]);
    db.questionTypePerformance.findMany.mockResolvedValue([]);
    db.userGrammarViolation.findMany.mockResolvedValue([]);
    db.userGrammarProficiency.findMany.mockResolvedValue([]);
    db.vocabulary.findMany.mockResolvedValue([]);

    const service = new WeaknessService(db as unknown as DatabaseService);
    const overview = await service.getWeaknessOverview('new-user');

    expect(overview.summary.hasAnyData).toBe(false);
    expect(overview.summary.overallBand).toBeNull();
    expect(overview.summary.targetBand).toBe(7.0);
    expect(overview.skills).toHaveLength(4);
    expect(overview.topActions).toEqual([]);
  });

  it('aggregates multi-signal diagnostics across skills, parts, question types, criteria, grammar, and SM-2 vocab', async () => {
    const db = createMockDb();
    const pastDate = new Date(Date.now() - 86400_000);

    db.user.findUnique.mockResolvedValue({ targetBandScore: 7.5, targetExamDate: null });
    db.userTestResult.findMany.mockResolvedValue([
      { bandScore: 6.5, finishedAt: new Date(), test: { testType: 'READING' } },
      { bandScore: 6.0, finishedAt: pastDate, test: { testType: 'READING' } },
      { bandScore: 5.5, finishedAt: new Date(), test: { testType: 'WRITING' } },
    ]);
    db.$queryRaw.mockResolvedValue([
      { skillType: 'READING', partNumber: 1, totalAttempts: 10, correctCount: 8 },
      { skillType: 'READING', partNumber: 3, totalAttempts: 10, correctCount: 4 },
    ]);
    db.userWritingSubmission.findMany.mockResolvedValue([
      {
        aiOverallScore: 5.5,
        writingTask: { taskType: 'TASK2' },
        aiDetailedFeedback: {
          ta: { score: 6.0 },
          cc: { score: 5.5 },
          lr: { score: 6.0 },
          gra: { score: 5.0 },
        },
      },
    ]);
    db.userSpeakingSubmission.findMany.mockResolvedValue([]);
    db.questionTypePerformance.findMany.mockResolvedValue([
      {
        skillType: 'READING',
        questionType: 'TRUE_FALSE_NOT_GIVEN',
        totalAttempts: 12,
        correctCount: 5,
        errorRate: 0.583,
        lastAttemptAt: new Date(),
      },
    ]);
    db.userGrammarViolation.findMany.mockResolvedValue([
      {
        id: 'v1',
        idGrammar: 'g-passive',
        source: 'WRITING',
        userSentence: 'The report was write yesterday.',
        correctedSentence: 'The report was written yesterday.',
        createdAt: new Date(),
        grammar: {
          idGrammar: 'g-passive',
          title: 'Passive Voice',
          categories: [{ category: { name: 'Verb Forms' } }],
        },
      },
    ]);
    db.userGrammarProficiency.findMany.mockResolvedValue([
      {
        idGrammar: 'g-passive',
        proficiency: 'WEAK',
        totalAttempts: 6,
        correctCount: 2,
        wrongCount: 4,
        violations: 1,
        grammar: {
          idGrammar: 'g-passive',
          title: 'Passive Voice',
          categories: [{ category: { name: 'Verb Forms' } }],
        },
      },
    ]);
    db.vocabulary.findMany.mockResolvedValue([
      {
        idVocab: 'v-1',
        word: 'ubiquitous',
        phonetic: '/juːˈbɪk.wɪ.təs/',
        meaning: 'có mặt ở khắp nơi',
        VocabType: 'ADJECTIVE',
        mastery: {
          status: 'WEAK',
          easinessFactor: 1.7,
          accuracy: 0.4,
          timesReviewed: 4,
          totalAttempts: 5,
          nextReviewAt: pastDate,
        },
      },
    ]);

    const service = new WeaknessService(db as unknown as DatabaseService);
    const res = await service.getWeaknessOverview('u1');

    expect(res.summary.hasAnyData).toBe(true);
    expect(res.summary.weakestSkill?.skill).toBe('WRITING');
    expect(res.summary.weakQuestionTypeCount).toBe(1);
    expect(res.summary.dueVocabCount).toBe(1);
    expect(res.summary.strugglingVocabCount).toBe(1);

    const readingSkill = res.skills.find((s) => s.skill === 'READING');
    expect(readingSkill?.trendDelta).toBe(0.5);
    expect(res.partPerformance.READING[2].status).toBe('weak');
    expect(res.criteria.WRITING.weakest?.key).toBe('grammaticalRangeAndAccuracy');
    expect(res.grammar[0]).toMatchObject({
      idGrammar: 'g-passive',
      title: 'Passive Voice',
      accuracy: 33,
    });
    expect(res.grammar[0].recentExamples).toHaveLength(1);
    expect(res.vocab.strugglingWords[0].word).toBe('ubiquitous');
    expect(res.topActions.length).toBeGreaterThanOrEqual(3);
  });
});
