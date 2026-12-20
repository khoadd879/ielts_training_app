import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { GrammarService } from './grammar.service';
import { GrammarController } from './grammar.controller';

describe('grammar practice', () => {
  const exercise = {
    id: 'exercise', idGrammar: 'grammar', type: 'multiple_choice',
    content: { options: ['correct', 'wrong'], correct: 0 },
    grammar: { title: 'Grammar' },
  };
  const db = {
    user: { findUnique: jest.fn() },
    grammar: { findUnique: jest.fn() },
    grammarCategory: { findUnique: jest.fn() },
    grammarsOnCategories: { findMany: jest.fn() },
    grammarExercise: { findMany: jest.fn(), findUnique: jest.fn() },
    userGrammarExerciseSR: { findMany: jest.fn() },
    userGrammarProficiency: { findMany: jest.fn(), findUnique: jest.fn() },
    userGrammarExerciseResult: { findMany: jest.fn() },
  };
  const service = new GrammarService(db as any, {} as any);

  beforeEach(() => {
    jest.resetAllMocks();
    db.grammar.findUnique.mockResolvedValue(exercise.grammar);
    db.grammarCategory.findUnique.mockResolvedValue({ idUser: null });
    db.grammarExercise.findMany.mockResolvedValue([exercise]);
    db.grammarExercise.findUnique.mockResolvedValue(exercise);
    db.userGrammarExerciseSR.findMany.mockResolvedValue([{ idExercise: 'exercise' }]);
  });

  it('does not treat a blank multiple-choice answer as index zero', () => {
    expect((service as any).gradeExercise(exercise, ' ').isCorrect).toBe(false);
    expect((service as any).gradeExercise(exercise, '0').isCorrect).toBe(true);
  });

  it('hides correct answers in topic and due practice', async () => {
    const topic = await service.getPracticeByTopic('grammar');
    const due = await service.getDueReviews('learner', 'grammar');
    expect(topic.data[0].content).toEqual({ options: ['correct', 'wrong'] });
    expect(due.data[0].content).toEqual(topic.data[0].content);
  });

  it('samples all eligible exercises in the selected category', async () => {
    const results = await (service.getRandomExercises as any).call(service, 'learner', 1, 'category');
    expect(results).toHaveLength(1);
    expect(db.grammarExercise.findMany.mock.calls[0][0]).not.toHaveProperty('take');
    expect(db.grammarExercise.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { grammar: { categories: { some: { idGrammarCategory: 'category' } } } },
    }));
  });

  it('rejects a private category owned by another learner', async () => {
    db.grammarCategory.findUnique.mockResolvedValue({ idUser: 'other' });
    await expect((service.getRandomExercises as any).call(service, 'learner', 1, 'category'))
      .rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects answers for an exercise from another topic', async () => {
    await expect((service.submitSingleAnswer as any).call(service, 'learner', 'exercise', '0', 'other'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects owner spoofing', () => {
    const controller = new GrammarController(service);
    expect(() => (controller.remove as any)('grammar', 'admin', { user: { userId: 'learner' } }))
      .toThrow(NotFoundException);
  });

  it('computes learning topics sequentially without TDZ ReferenceError when category has >= 2 topics', async () => {
    db.user.findUnique.mockResolvedValue({ idUser: 'learner' });
    db.grammarCategory.findUnique.mockResolvedValue({
      idGrammarCategory: 'cat-1',
      name: 'Tenses',
      idUser: null,
    });
    db.grammarsOnCategories.findMany.mockResolvedValue([
      { grammar: { idGrammar: 'g1', title: 'Present Simple', explanation: 'desc1', level: 'Low', _count: { exercises: 5 } } },
      { grammar: { idGrammar: 'g2', title: 'Past Simple', explanation: 'desc2', level: 'Low', _count: { exercises: 5 } } },
      { grammar: { idGrammar: 'g3', title: 'Future Simple', explanation: 'desc3', level: 'Mid', _count: { exercises: 5 } } },
    ]);
    db.userGrammarProficiency.findMany.mockResolvedValue([
      { idGrammar: 'g1', proficiency: 'STRONG' },
    ]);
    db.userGrammarExerciseResult.findMany.mockResolvedValue([]);

    const res = await service.getLearningTopics('learner', 'cat-1');
    expect(res.data.topics.map((t: any) => t.status)).toEqual(['done', 'available', 'locked']);
  });
});

describe('grammar lesson detail', () => {
  const db = {
    grammar: { findUnique: jest.fn() },
    grammarExercise: { findMany: jest.fn() },
    userGrammarExerciseSR: { findMany: jest.fn() },
    userGrammarProficiency: { findUnique: jest.fn() },
    userGrammarExerciseResult: { findMany: jest.fn() },
  };
  const service = new GrammarService(db as any, {} as any);

  beforeEach(() => {
    jest.resetAllMocks();
    db.userGrammarProficiency.findUnique.mockResolvedValue(null);
    db.userGrammarExerciseSR.findMany.mockResolvedValue([]);
    db.grammarExercise.findMany.mockResolvedValue([]);
    db.userGrammarExerciseResult.findMany.mockResolvedValue([]);
  });

  it('returns normalized lesson detail with cefr, counts, and user progress', async () => {
    db.grammar.findUnique.mockResolvedValue({
      idGrammar: 'conditionals',
      title: 'Conditionals',
      explanation: 'Câu điều kiện:\n• Type 1\n• Type 2',
      level: 'Mid',
      examples: [
        { sentence: 'If it rains, we will stay inside.', note: 'Type 1' },
      ],
      commonMistakes: [
        {
          wrong: 'If I was you, I would go.',
          right: 'If I were you, I would go.',
          explanation: 'Use were for unreal present.',
        },
      ],
      _count: { exercises: 6 },
    });
    db.userGrammarProficiency.findUnique.mockResolvedValue({
      proficiency: 'MEDIUM',
      totalAttempts: 4,
      correctCount: 3,
      wrongCount: 1,
      violations: 2,
    });
    db.userGrammarExerciseSR.findMany.mockResolvedValue([
      { idExercise: 'ex-1' },
      { idExercise: 'ex-2' },
    ]);
    db.grammarExercise.findMany.mockResolvedValue([{ id: 'ex-1' }]);

    const res = await (service as any).getLessonDetail('conditionals', 'learner');

    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      idGrammar: 'conditionals',
      title: 'Conditionals',
      explanation: 'Câu điều kiện:\n• Type 1\n• Type 2',
      level: 'Mid',
      cefr: 'B2',
      examples: [
        { sentence: 'If it rains, we will stay inside.', note: 'Type 1' },
      ],
      commonMistakes: [
        {
          wrong: 'If I was you, I would go.',
          right: 'If I were you, I would go.',
          explanation: 'Use were for unreal present.',
        },
      ],
      exerciseCount: 6,
      dueCount: 1,
      progress: {
        proficiency: 'MEDIUM',
        totalAttempts: 4,
        correctCount: 3,
        wrongCount: 1,
        accuracy: 75,
        violations: 2,
        percentage: 67,
      },
    });
  });

  it('normalizes mixed legacy commonMistakes and filters non-mistake and degenerate entries', async () => {
    db.grammar.findUnique.mockResolvedValue({
      idGrammar: 'tenses',
      title: 'Verb Tenses',
      explanation: 'Tenses overview',
      level: 'Low',
      examples: null,
      commonMistakes: JSON.stringify([
        {
          type: 'error_correction',
          wrong: 'I have went there.',
          correct: 'I have gone there.',
          explanation: 'Use V3 gone.',
        },
        {
          mistake: 'She don\'t like it.',
          correction: 'She doesn\'t like it.',
          type: null,
        },
        {
          wrong: 'He go home.',
          right: 'He goes home.',
          type: '',
        },
        {
          type: 'cloze',
          sentence: 'I ___ here since 2010.',
          answer: 'have lived',
        },
        {
          type: 'multiple_choice',
          question: 'Pick one',
          options: ['a', 'b'],
          correct: 0,
        },
        {
          type: 'error_correction',
          wrong: 'Same sentence.',
          correct: 'Same sentence.',
          explanation: 'Degenerate duplicate should be dropped.',
        },
      ]),
      _count: { exercises: 0 },
    });

    const res = await (service as any).getLessonDetail('tenses', 'learner');

    expect(res.data.commonMistakes).toEqual([
      {
        wrong: 'I have went there.',
        right: 'I have gone there.',
        explanation: 'Use V3 gone.',
      },
      {
        wrong: 'She don\'t like it.',
        right: 'She doesn\'t like it.',
      },
      {
        wrong: 'He go home.',
        right: 'He goes home.',
      },
    ]);
    expect(res.data.examples).toEqual([]);
    expect(res.data.progress.percentage).toBe(0);
  });

  it('handles JSON string, malformed string, and incomplete items in examples safely', async () => {
    db.grammar.findUnique.mockResolvedValueOnce({
      idGrammar: 'articles',
      title: 'Articles',
      explanation: 'Articles',
      level: 'Low',
      examples: JSON.stringify([
        { sentence: '  She is an honest person. ', note: ' Vowel sound ' },
        { sentence: '   ', note: 'blank should drop' },
        { note: 'missing sentence' },
        { sentence: 'The sun rises in the east.' },
      ]),
      commonMistakes: 'not-valid-json',
      _count: { exercises: 2 },
    });

    const res1 = await (service as any).getLessonDetail('articles', 'learner');
    expect(res1.data.examples).toEqual([
      { sentence: 'She is an honest person.', note: 'Vowel sound' },
      { sentence: 'The sun rises in the east.' },
    ]);
    expect(res1.data.commonMistakes).toEqual([]);

    db.grammar.findUnique.mockResolvedValueOnce({
      idGrammar: 'articles',
      title: 'Articles',
      explanation: 'Articles',
      level: 'Low',
      examples: '{bad json',
      commonMistakes: null,
      _count: { exercises: 0 },
    });

    const res2 = await (service as any).getLessonDetail('articles', 'learner');
    expect(res2.data.examples).toEqual([]);
  });

  it('throws NotFoundException when topic does not exist', async () => {
    db.grammar.findUnique.mockResolvedValue(null);
    await expect((service as any).getLessonDetail('missing-id', 'learner'))
      .rejects.toBeInstanceOf(NotFoundException);
  });

  it('controller delegates GET :idGrammar with authenticated userId', async () => {
    const mockService = { getLessonDetail: jest.fn().mockResolvedValue({ status: 200, data: {} }) };
    const controller = new GrammarController(mockService as any);
    await (controller as any).getLessonDetail('conditionals', { user: { userId: 'u-123' } });
    expect(mockService.getLessonDetail).toHaveBeenCalledWith('conditionals', 'u-123');
  });

  it('marks daily GRAMMAR task complete, pins topic, and invalidates study planner caches once all topic exercises are answered today', async () => {
    const cacheMock = {
      set: jest.fn().mockResolvedValue(undefined),
      del: jest.fn().mockResolvedValue(undefined),
    };
    const dbMock: any = {
      grammarExercise: { count: jest.fn().mockResolvedValue(5) },
      userGrammarExerciseResult: {
        findMany: jest.fn().mockResolvedValue([
          { idExercise: 'conditionals-0' },
          { idExercise: 'conditionals-1' },
          { idExercise: 'conditionals-2' },
          { idExercise: 'conditionals-3' },
          { idExercise: 'conditionals-4' },
        ]),
      },
      userDailyTaskCompletion: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const svc = new GrammarService(dbMock, cacheMock as any);

    const completed = await (svc as any).markDailyGrammarTaskIfCompleted('learner', 'conditionals');
    expect(completed).toBe(true);
    expect(dbMock.userDailyTaskCompletion.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          idUser: 'learner',
          taskType: 'GRAMMAR',
          completed: true,
        }),
      }),
    );
    expect(cacheMock.set).toHaveBeenCalledWith(
      expect.stringMatching(/^grammar-daily-pinned:learner:/),
      'conditionals',
      expect.any(Number),
    );
    expect(cacheMock.del).toHaveBeenCalledWith('study-plan:learner:6');
    expect(cacheMock.del).toHaveBeenCalledWith('weekly:learner:0');

    // Partial progress (2/5) should NOT prematurely complete the daily task
    dbMock.userDailyTaskCompletion.upsert.mockClear();
    dbMock.userGrammarExerciseResult.findMany.mockResolvedValueOnce([
      { idExercise: 'conditionals-0' },
      { idExercise: 'conditionals-1' },
    ]);
    const partial = await (svc as any).markDailyGrammarTaskIfCompleted('learner', 'conditionals');
    expect(partial).toBe(false);
    expect(dbMock.userDailyTaskCompletion.upsert).not.toHaveBeenCalled();
  });
});
