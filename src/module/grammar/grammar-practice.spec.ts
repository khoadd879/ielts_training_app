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
    grammar: { findUnique: jest.fn() },
    grammarCategory: { findUnique: jest.fn() },
    grammarExercise: { findMany: jest.fn(), findUnique: jest.fn() },
    userGrammarExerciseSR: { findMany: jest.fn() },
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
});
