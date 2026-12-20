import type { GrammarViolation, WritingGradingResult } from '../prompts/writing.prompt';

const RUBRIC_KEYS = [
  'taskAchievement', 'coherenceAndCohesion', 'lexicalResource', 'grammaticalRangeAndAccuracy',
] as const;
const CRITERIA = ['TA', 'CC', 'LR', 'GRA'] as const;
type Correction = WritingGradingResult['detailedCorrections'][number];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isViolation(value: unknown): value is GrammarViolation {
  return isObject(value)
    && typeof value.idGrammar === 'string'
    && typeof value.userSentence === 'string'
    && typeof value.correctedSentence === 'string'
    && typeof value.explanation === 'string';
}

function isCorrection(value: unknown): value is Correction {
  return isObject(value)
    && typeof value.original === 'string'
    && typeof value.corrected === 'string'
    && typeof value.explanation === 'string'
    && CRITERIA.some(criterion => criterion === value.criterion);
}

export function parseWritingResult(text: string) {
  const fencedJson = text.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  const raw: unknown = JSON.parse(fencedJson?.[1] ?? text);
  if (!isObject(raw)) throw new Error('Invalid Writing grading result');

  const rubric = Object.fromEntries(RUBRIC_KEYS.map(key => {
    const criterion = raw[key];
    if (!isObject(criterion)
      || typeof criterion.score !== 'number'
      || criterion.score < 0 || criterion.score > 9 || !Number.isInteger(criterion.score * 2)
      || typeof criterion.comment !== 'string' || !criterion.comment.trim()) {
      throw new Error(`Invalid Writing rubric criterion: ${key}`);
    }
    return [key, { score: criterion.score, comment: criterion.comment }];
  })) as Pick<WritingGradingResult, typeof RUBRIC_KEYS[number]>;

  const overallScore = Math.round(RUBRIC_KEYS.reduce((sum, key) => sum + rubric[key].score, 0) / 2) / 2;
  const generalFeedback = typeof raw.generalFeedback === 'string'
    ? raw.generalFeedback.replace(/^(Overall Band\s*:?\s*)\d+(?:\.\d+)?/i, (_, label: string) => `${label}${overallScore.toFixed(1)}`)
    : '';

  return {
    overallScore,
    feedback: {
      ...rubric,
      generalFeedback,
      detailedCorrections: Array.isArray(raw.detailedCorrections) ? raw.detailedCorrections.filter(isCorrection) : [],
    },
    grammarViolations: Array.isArray(raw.grammarViolations) ? raw.grammarViolations.filter(isViolation) : [],
  };
}
