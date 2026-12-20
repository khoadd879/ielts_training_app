import { VOCAB_SEED_PART_1, type CuratedVocabEntry } from './vocab-seed-part1';
import { VOCAB_SEED_PART_2 } from './vocab-seed-part2';

export type { CuratedVocabEntry };

export const CURATED_IELTS_VOCAB_TOPICS = [
  'Environment',
  'Education',
  'Technology',
  'Health',
  'Society',
  'Work',
  'Crime',
  'Sports',
  'Arts',
  'Cooking',
] as const;

export const CURATED_IELTS_VOCAB_SEEDS: CuratedVocabEntry[] = [
  ...VOCAB_SEED_PART_1,
  ...VOCAB_SEED_PART_2,
];
