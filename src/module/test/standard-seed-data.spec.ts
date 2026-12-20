import { QuestionType } from '@prisma/client';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const seedBuilders = require('../../../scripts/seed-standard-ielts-tests');

describe('Standard IELTS test seed suite (8 full tests across 4 skills)', () => {
  const dummyUserId = 'seed-author-id';
  const dummyAudios = [
    'https://example.com/part1.mp3',
    'https://example.com/part2.mp3',
    'https://example.com/part3.mp3',
    'https://example.com/part4.mp3',
  ];

  const reading1 = seedBuilders.buildReadingTest(dummyUserId);
  const reading2 = seedBuilders.buildReadingTest2(dummyUserId);
  const listening1 = seedBuilders.buildListeningTest(dummyUserId, dummyAudios);
  const listening2 = seedBuilders.buildListeningTest2(dummyUserId, dummyAudios);
  const writing1 = seedBuilders.buildWritingTest(dummyUserId);
  const writing2 = seedBuilders.buildWritingTest2(
    dummyUserId,
    seedBuilders.WRITING_TASK1_CHART_URL,
  );
  const speaking1 = seedBuilders.buildSpeakingTest(dummyUserId);
  const speaking2 = seedBuilders.buildSpeakingTest2(dummyUserId);

  const collectQuestions = (testSpec: any) =>
    testSpec.parts.flatMap((p: any) =>
      p.questionGroups.flatMap((g: any) => g.questions),
    );

  it('produces exact 40-question Reading & Listening tests with consecutive numbering 1..40', () => {
    for (const testSpec of [reading1, reading2, listening1, listening2]) {
      const qs = collectQuestions(testSpec);
      expect(testSpec.numberQuestion).toBe(40);
      expect(qs).toHaveLength(40);
      expect(qs.map((q: any) => q.questionNumber)).toEqual(
        Array.from({ length: 40 }, (_, i) => i + 1),
      );
    }
  });

  it('covers all 14 QuestionType enum values across Reading Standard Tests 1 & 2', () => {
    const readingTypes = new Set<string>(
      [...collectQuestions(reading1), ...collectQuestions(reading2)].map(
        (q: any) => q.questionType,
      ),
    );
    const allEnumTypes = Object.values(QuestionType);
    for (const qt of allEnumTypes) {
      expect(readingTypes.has(qt)).toBe(true);
    }
  });

  it('covers all 10 authentic IELTS Listening QuestionTypes across Listening Standard Tests 1 & 2', () => {
    const listeningTypes = new Set<string>(
      [...collectQuestions(listening1), ...collectQuestions(listening2)].map(
        (q: any) => q.questionType,
      ),
    );
    const expectedListeningTypes = [
      QuestionType.NOTE_COMPLETION,
      QuestionType.TABLE_COMPLETION,
      QuestionType.SENTENCE_COMPLETION,
      QuestionType.SUMMARY_COMPLETION,
      QuestionType.FLOW_CHART_COMPLETION,
      QuestionType.SHORT_ANSWER,
      QuestionType.MULTIPLE_CHOICE,
      QuestionType.MATCHING_FEATURES,
      QuestionType.MATCHING_INFORMATION,
      QuestionType.DIAGRAM_LABELING,
    ];
    for (const qt of expectedListeningTypes) {
      expect(listeningTypes.has(qt)).toBe(true);
    }
  });

  it('validates grading metadata on every single Reading & Listening question', () => {
    const allQuestions = [
      ...collectQuestions(reading1),
      ...collectQuestions(reading2),
      ...collectQuestions(listening1),
      ...collectQuestions(listening2),
    ];

    for (const q of allQuestions) {
      const m = q.metadata;
      expect(m).toBeDefined();
      expect(m.type).toBe(q.questionType);

      if (q.questionType === QuestionType.MULTIPLE_CHOICE) {
        expect(Array.isArray(m.options)).toBe(true);
        expect(m.options.length).toBeGreaterThanOrEqual(3);
        expect(Array.isArray(m.correctOptionIndexes)).toBe(true);
        expect(m.correctOptionIndexes.length).toBeGreaterThan(0);
      } else if (
        q.questionType === QuestionType.TRUE_FALSE_NOT_GIVEN ||
        q.questionType === QuestionType.YES_NO_NOT_GIVEN
      ) {
        expect(typeof m.correctAnswer).toBe('string');
      } else if (q.questionType === QuestionType.MATCHING_HEADING) {
        expect(Array.isArray(m.headings)).toBe(true);
        expect(typeof m.correctHeadingIndex).toBe('number');
      } else if (q.questionType === QuestionType.MATCHING_INFORMATION) {
        expect(Array.isArray(m.paragraphLabels)).toBe(true);
        expect(m.paragraphLabels).toContain(m.correctParagraph);
      } else if (q.questionType === QuestionType.MATCHING_FEATURES) {
        expect(Array.isArray(m.features)).toBe(true);
        expect(m.features.map((f: any) => f.label)).toContain(m.correctFeatureLabel);
      } else if (q.questionType === QuestionType.MATCHING_SENTENCE_ENDINGS) {
        expect(Array.isArray(m.endings)).toBe(true);
        expect(m.endings.map((e: any) => e.label)).toContain(m.correctEndingLabel);
      } else if (q.questionType === QuestionType.DIAGRAM_LABELING) {
        expect(Array.isArray(m.wordBank)).toBe(true);
        expect(Array.isArray(m.correctAnswers)).toBe(true);
        expect(m.correctAnswers.length).toBeGreaterThanOrEqual(2);
      } else {
        expect(Array.isArray(m.correctAnswers)).toBe(true);
        expect(m.correctAnswers.length).toBeGreaterThan(0);
      }
    }
  });

  it('provides 2 complete Writing tests and 2 complete Speaking tests', () => {
    for (const w of [writing1, writing2]) {
      expect(w.writingTasks).toHaveLength(2);
      expect(w.writingTasks[0].image).toBeTruthy();
      expect(w.writingTasks[0].instructions).toBeTruthy();
      expect(w.writingTasks[0].timeLimit).toBe(1200);
      expect(w.writingTasks[1].instructions).toBeTruthy();
      expect(w.writingTasks[1].timeLimit).toBe(2400);
    }
    for (const s of [speaking1, speaking2]) {
      expect(s.speakingTasks).toHaveLength(3);
    }
  });
});
