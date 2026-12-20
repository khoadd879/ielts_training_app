import { VocabType } from '@prisma/client';
import {
  CURATED_IELTS_VOCAB_SEEDS,
  CURATED_IELTS_VOCAB_TOPICS,
} from '../../../prisma/vocab-seed-data';
import {
  cleanTextField,
  validateVocabSeedFields,
} from './vocab-seed-validator';

const VIETNAMESE_CHAR_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;

function stemAppearsInExample(word: string, example: string): boolean {
  const lowerEx = example.toLowerCase();
  const cleanWord = word.trim().toLowerCase();
  if (lowerEx.includes(cleanWord)) return true;

  // Handle common inflections (e.g., subsidy -> subsidies, allergy -> allergies,
  // redundancy -> redundancies, delicacy -> delicacies, rehabilitate -> rehabilitated)
  if (cleanWord.endsWith('y') && cleanWord.length > 3) {
    if (lowerEx.includes(`${cleanWord.slice(0, -1)}ies`)) return true;
  }
  if (cleanWord.endsWith('e') && cleanWord.length > 3) {
    if (lowerEx.includes(`${cleanWord.slice(0, -1)}ing`)) return true;
    if (lowerEx.includes(`${cleanWord}d`)) return true;
  }
  if (cleanWord.includes(' ')) {
    const parts = cleanWord.split(' ');
    return parts.every((p) => lowerEx.includes(p.length > 4 ? p.slice(0, -1) : p));
  }
  return false;
}

describe('Curated IELTS VocabSeed Data Integrity', () => {
  it('contains 350 unique words evenly distributed (35 per topic across 10 topics)', () => {
    expect(CURATED_IELTS_VOCAB_SEEDS).toHaveLength(350);

    const seen = new Set<string>();
    const countsByTopic: Record<string, number> = {};

    for (const entry of CURATED_IELTS_VOCAB_SEEDS) {
      const key = entry.word.trim().toLowerCase();
      expect(seen.has(key)).toBe(false);
      seen.add(key);

      countsByTopic[entry.topic] = (countsByTopic[entry.topic] || 0) + 1;
    }

    for (const topic of CURATED_IELTS_VOCAB_TOPICS) {
      expect(countsByTopic[topic]).toBe(35);
    }
  });

  it('preserves all 9 ClozeBlank-referenced VocabSeed entries with matching VocabType', () => {
    const required: Array<[string, VocabType]> = [
      ['climate', VocabType.NOUN],
      ['pollution', VocabType.NOUN],
      ['habitat', VocabType.NOUN],
      ['biodiversity', VocabType.NOUN],
      ['technology', VocabType.NOUN],
      ['innovation', VocabType.NOUN],
      ['health', VocabType.NOUN],
      ['nutrition', VocabType.NOUN],
      ['ephemeral', VocabType.ADJECTIVE],
    ];

    for (const [word, type] of required) {
      const found = CURATED_IELTS_VOCAB_SEEDS.find(
        (item) => item.word === word && item.VocabType === type,
      );
      expect(found).toBeDefined();
    }
  });

  it('passes quality validation, IPA format, Vietnamese meaning, and contextual example checks for every word', () => {
    const failures: string[] = [];

    for (const entry of CURATED_IELTS_VOCAB_SEEDS) {
      const err = validateVocabSeedFields({
        word: entry.word,
        meaning: entry.meaning,
        phonetic: entry.phonetic,
        example: entry.example,
      });
      if (err) failures.push(`${entry.word}: ${err}`);

      if (!/^\/[^/]+\/$/.test(entry.phonetic)) {
        failures.push(`${entry.word}: invalid IPA format "${entry.phonetic}"`);
      }
      if (!VIETNAMESE_CHAR_RE.test(entry.meaning)) {
        failures.push(`${entry.word}: meaning lacks Vietnamese text "${entry.meaning}"`);
      }
      if (entry.example.length < 35 || !/[.!?]$/.test(entry.example)) {
        failures.push(`${entry.word}: weak example "${entry.example}"`);
      }
      if (!stemAppearsInExample(entry.word, entry.example)) {
        failures.push(`${entry.word}: example does not contain word -> "${entry.example}"`);
      }
    }

    expect(failures).toEqual([]);
  });
});

describe('validateVocabSeedFields', () => {
  it('rejects shifted CSV / dirty rows observed in legacy database', () => {
    expect(
      validateVocabSeedFields({
        word: '/liːp/',
        phonetic: 'nhảy vọt',
        meaning: '/flæp/',
      }),
    ).toBeTruthy();

    expect(
      validateVocabSeedFields({
        word: 'vỗ (cánh)',
        phonetic: 'controlled descent',
        meaning: 'sự đáp có kiểm soát',
      }),
    ).toBeTruthy();

    expect(
      validateVocabSeedFields({
        word: 'abandon',
        meaning: 'abandon',
      }),
    ).toBeTruthy();

    expect(
      validateVocabSeedFields({
        word: 'sustainable',
        meaning: 'bền vững',
        phonetic: 'bền vững tiếng Việt',
      }),
    ).toBeTruthy();
  });

  it('accepts clean entries and normalizes whitespace & apostrophes', () => {
    expect(cleanTextField("  city’s   heritage  ")).toBe("city's heritage");
    expect(
      validateVocabSeedFields({
        word: 'sustainable',
        meaning: 'bền vững',
        phonetic: '/səˈsteɪnəbl/',
        example: 'Cities need sustainable transport systems.',
      }),
    ).toBeNull();
  });
});
