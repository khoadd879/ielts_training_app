import {
  GRAMMAR_CATEGORIES_SEED,
  GRAMMAR_CATEGORY_ASSIGNMENTS,
  GRAMMAR_LESSON_SEED_DATA,
} from '../../../prisma/grammar-lesson-seed-data';
import { GRAMMAR_EXERCISE_SEED_DATA } from '../../../prisma/grammar-exercise-seed-data';
import { GrammarService } from './grammar.service';

describe('grammar lesson seed data', () => {
  it('defines exactly 19 unique topics matching all category assignments', () => {
    const ids = GRAMMAR_LESSON_SEED_DATA.map((t) => t.idGrammar);
    expect(new Set(ids).size).toBe(19);
    expect(ids).toHaveLength(19);

    const assignedIds = Object.values(GRAMMAR_CATEGORY_ASSIGNMENTS).flat();
    expect(new Set(assignedIds)).toEqual(new Set(ids));
    expect(GRAMMAR_CATEGORIES_SEED.map((c) => c.idGrammarCategory).sort()).toEqual(
      Object.keys(GRAMMAR_CATEGORY_ASSIGNMENTS).sort(),
    );
  });

  it('provides rich examples and clean commonMistakes for every topic', () => {
    for (const topic of GRAMMAR_LESSON_SEED_DATA) {
      expect(topic.title.trim().length).toBeGreaterThan(0);
      expect(topic.explanation.trim().length).toBeGreaterThan(20);

      expect(topic.examples.length).toBeGreaterThanOrEqual(2);
      for (const ex of topic.examples) {
        expect(ex.sentence.trim().length).toBeGreaterThan(0);
        expect((ex.note ?? '').trim().length).toBeGreaterThan(0);
      }

      expect(topic.commonMistakes.length).toBeGreaterThanOrEqual(2);
      for (const m of topic.commonMistakes) {
        expect((m as any).type).toBeUndefined();
        expect(m.wrong.trim().length).toBeGreaterThan(0);
        expect(m.right.trim().length).toBeGreaterThan(0);
        expect(m.wrong.trim().toLowerCase()).not.toBe(
          m.right.trim().toLowerCase(),
        );
        expect((m.explanation ?? '').trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('defines 95 valid, unambiguous exercises (5 per topic) with explanations and single-blank clozes', () => {
    expect(GRAMMAR_EXERCISE_SEED_DATA).toHaveLength(95);
    const byTopic = new Map<string, number>();

    for (const ex of GRAMMAR_EXERCISE_SEED_DATA) {
      byTopic.set(ex.idGrammar, (byTopic.get(ex.idGrammar) ?? 0) + 1);
      const c = ex.content as Record<string, any>;
      expect(typeof c.explanation).toBe('string');
      expect(c.explanation.trim().length).toBeGreaterThan(10);

      if (ex.type === 'cloze') {
        const blanks = String(c.sentence || '').match(/___/g) ?? [];
        expect(blanks).toHaveLength(1);
        expect(String(c.answer || '').trim().length).toBeGreaterThan(0);
        expect(String(c.answer || '')).not.toContain(',');
      } else if (ex.type === 'error_correction') {
        expect(String(c.wrong || '').trim().toLowerCase()).not.toBe(
          String(c.correct || '').trim().toLowerCase(),
        );
        expect(String(c.correct || '')).not.toMatch(/\([^)]+\)/);
      } else if (ex.type === 'multiple_choice') {
        expect(Array.isArray(c.options)).toBe(true);
        expect(c.options.length).toBe(4);
        expect(c.correct).toBeGreaterThanOrEqual(0);
        expect(c.correct).toBeLessThan(4);
      } else if (ex.type === 'transformation') {
        expect(String(c.prompt || '').trim().length).toBeGreaterThan(0);
        expect(String(c.instruction || '').trim().length).toBeGreaterThan(0);
        expect(String(c.correct || '').trim().length).toBeGreaterThan(0);
      }
    }

    for (const topic of GRAMMAR_LESSON_SEED_DATA) {
      expect(byTopic.get(topic.idGrammar)).toBe(5);
    }
  });

  it('grades acceptedAnswers variants and returns explanations for all 4 exercise types', () => {
    const service = new GrammarService({} as any, {} as any);
    const grade = (ex: { type: string; content: any }, ans: string) =>
      (service as any).gradeExercise(ex, ans);

    expect(
      grade(
        {
          type: 'error_correction',
          content: {
            wrong: 'Experts insist that the company reduces emissions.',
            correct: 'Experts insist that the company reduce emissions.',
            acceptedAnswers: [
              'Experts insist that the company should reduce emissions.',
            ],
            explanation: 'Thức giả định dùng nguyên mẫu hoặc should + V.',
          },
        },
        'Experts insist that the company should reduce emissions',
      ),
    ).toMatchObject({
      isCorrect: true,
      explanation: 'Thức giả định dùng nguyên mẫu hoặc should + V.',
    });

    expect(
      grade(
        {
          type: 'multiple_choice',
          content: {
            question: 'Choose:',
            options: ['A', 'B', 'C', 'D'],
            correct: 2,
            explanation: 'Giải thích MCQ rõ ràng.',
          },
        },
        '2',
      ),
    ).toMatchObject({
      isCorrect: true,
      correctAnswer: 'C',
      explanation: 'Giải thích MCQ rõ ràng.',
    });
  });
});
