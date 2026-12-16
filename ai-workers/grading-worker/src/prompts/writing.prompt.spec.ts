import assert from 'node:assert/strict';
import test from 'node:test';
import { buildWritingPrompt } from './writing.prompt';

const SAMPLE_GRAMMARS = [
  { idGrammar: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', title: 'Verb Tenses' },
  { idGrammar: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', title: 'Articles' },
  { idGrammar: 'cccccccc-cccc-cccc-cccc-cccccccccccc', title: 'Prepositions' },
];

test('buildWritingPrompt includes every grammar idGrammar in the prompt', () => {
  const prompt = buildWritingPrompt(
    'He go to school yesterday.',
    'Describe your hometown.',
    'Task2',
    SAMPLE_GRAMMARS,
  );

  for (const g of SAMPLE_GRAMMARS) {
    assert.ok(prompt.includes(g.idGrammar), `expected prompt to include ${g.idGrammar}`);
    assert.ok(prompt.includes(g.title), `expected prompt to include ${g.title}`);
  }
});

test('buildWritingPrompt emits grammar table header', () => {
  const prompt = buildWritingPrompt('essay text', 'prompt', 'Task2', SAMPLE_GRAMMARS);
  assert.ok(prompt.includes('GRAMMAR TOPICS'));
  assert.ok(prompt.includes('| idGrammar | Topic Name |'));
});

test('buildWritingPrompt asks for idGrammar (UUID) in JSON example', () => {
  const prompt = buildWritingPrompt('essay text', 'prompt', 'Task2', SAMPLE_GRAMMARS);
  assert.ok(prompt.includes('"idGrammar"'), 'expected idGrammar in JSON example');
  assert.ok(!prompt.includes('"topicId"'), 'must not reference old topicId field');
});

test('buildWritingPrompt with empty grammar list still renders valid prompt', () => {
  const prompt = buildWritingPrompt('essay', 'prompt', 'Task1', []);
  assert.ok(prompt.includes('GRAMMAR TOPICS'));
  // Text-only Task 1 should disclose the unavailable image
  assert.ok(prompt.includes('image'));
});

test('buildWritingPrompt Task2 branch does not include image instructions', () => {
  const prompt = buildWritingPrompt('essay', 'prompt', 'Task2', []);
  assert.ok(!prompt.includes('image (chart/graph/diagram'));
});

test('Prisma and legacy task types select the same Writing rubric', () => {
  for (const task of ['TASK1', 'Task1'] as const) {
    const prompt = buildWritingPrompt('essay', 'question', task, []);
    assert.match(prompt, /This is an IELTS Writing Task 1/);
    assert.doesNotMatch(prompt, /This is an IELTS Writing Task 2/);
  }
  for (const task of ['TASK2', 'Task2'] as const) {
    const prompt = buildWritingPrompt('essay', 'question', task, []);
    assert.match(prompt, /This is an IELTS Writing Task 2/);
  }
});

test('text-only Task 1 grading does not pretend to see the chart', () => {
  const prompt = buildWritingPrompt('essay', 'question', 'Task1', []);
  assert.doesNotMatch(prompt, /An image .* has been provided/);
  assert.match(prompt, /Do not infer or verify chart data/i);
});
