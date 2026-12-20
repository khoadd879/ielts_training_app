import assert from 'node:assert/strict';
import test from 'node:test';
import { buildSpeakingPrompt } from './speaking.prompt';

const SAMPLE_GRAMMARS = [
  { idGrammar: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', title: 'Verb Tenses' },
  { idGrammar: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', title: 'Articles' },
];

test('buildSpeakingPrompt includes every grammar idGrammar in the prompt', () => {
  const prompt = buildSpeakingPrompt(
    'Yesterday I go to market.',
    'Talk about your hobby',
    'What is your hobby? Why?',
    SAMPLE_GRAMMARS,
  );

  for (const g of SAMPLE_GRAMMARS) {
    assert.ok(prompt.includes(g.idGrammar), `expected prompt to include ${g.idGrammar}`);
    assert.ok(prompt.includes(g.title), `expected prompt to include ${g.title}`);
  }
});

test('buildSpeakingPrompt asks for idGrammar (UUID) in JSON example', () => {
  const prompt = buildSpeakingPrompt(
    'transcript',
    'task',
    'questions',
    SAMPLE_GRAMMARS,
  );
  assert.ok(prompt.includes('"idGrammar"'), 'expected idGrammar in JSON example');
  assert.ok(!prompt.includes('"topicId"'), 'must not reference old topicId field');
});

test('buildSpeakingPrompt with empty grammar list still renders valid prompt', () => {
  const prompt = buildSpeakingPrompt('transcript', 'task', 'questions', []);
  assert.ok(prompt.includes('GRAMMAR TOPICS'));
});
