import assert from 'node:assert/strict';
import test from 'node:test';
import axios, { type AxiosRequestConfig } from 'axios';
import type { GradingWriteMessage } from '@ai-workers/shared/types/messages';
import { processWriteGrading } from './write.handler';
import { createLocalLLMService, WritingModelBusyError } from '../services/local-llm.service';
import { parseWritingResult } from '../services/writing-result';
import neonModule = require('../services/neon.service');

const message = {
  submissionId: 'writing-1',
  userId: 'student-1',
  submissionText: 'An IELTS writing sample.',
  prompt: 'Discuss both views.',
  type: 'TASK2',
  gradingRevision: 'revision-2',
} satisfies GradingWriteMessage;

const result = {
  taskAchievement: { score: 6, comment: 'On topic' },
  coherenceAndCohesion: { score: 6, comment: 'Logically organized' },
  lexicalResource: { score: 6.5, comment: 'Some variety' },
  grammaticalRangeAndAccuracy: { score: 6.5, comment: 'Mostly accurate' },
  generalFeedback: 'Overall Band 7.0. Develop your examples.',
  grammarViolations: [{ idGrammar: 'grammar-1', userSentence: 'He go.', correctedSentence: 'He goes.', explanation: 'Agreement' }],
};

test('Writing stores a revision-guarded grade from the self-hosted model', async (t) => {
  type UpdateArgs = Parameters<ReturnType<typeof neonModule.createNeonService>['updateWritingSubmission']>;
  const update = t.mock.fn(async (..._args: UpdateArgs) => true);
  const saveViolations = t.mock.fn(async () => undefined);
  const disconnect = t.mock.fn(async () => undefined);
  t.mock.method(neonModule, 'createNeonService', () => ({
    getGrammarList: async () => [{ idGrammar: 'grammar-1', title: 'Subject-verb agreement' }],
    updateWritingSubmission: update,
    saveGrammarViolations: saveViolations,
    disconnect,
  }));

  const post = t.mock.method(axios, 'post', async (url: string, body: { system: string; prompt: string }, options: AxiosRequestConfig) => {
    const endpoint = process.env.WRITING_MODEL_URL || 'http://127.0.0.1:11435';
    assert.equal(url, new URL('/grade-writing', endpoint).href);
    assert.match(body.system, /Follow|Evaluate strictly/);
    assert.match(body.prompt, /An IELTS writing sample/);
    assert.match(body.prompt, /grammar-1/);
    assert.equal(options.maxRedirects, 0);
    assert.equal(options.proxy, false);
    return { data: { text: JSON.stringify(result) } };
  });

  await processWriteGrading(message);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(update.mock.callCount(), 1);
  const [id, text, revision, data] = update.mock.calls[0].arguments;
  assert.deepEqual([id, text, revision], ['writing-1', message.submissionText, 'revision-2']);
  assert.equal(data.aiGradingStatus, 'COMPLETED');
  assert.equal(data.aiOverallScore, 6.5);
  assert.equal(data.aiDetailedFeedback.generalFeedback, 'Overall Band 6.5. Develop your examples.');
  assert.equal(saveViolations.mock.callCount(), 1);
  assert.equal(disconnect.mock.callCount(), 1);
});

test('a busy self-hosted model leaves the Writing revision pending for redelivery', async (t) => {
  const update = t.mock.fn(async () => true);
  const disconnect = t.mock.fn(async () => undefined);
  t.mock.method(neonModule, 'createNeonService', () => ({
    getGrammarList: async () => [],
    updateWritingSubmission: update,
    disconnect,
  }));
  const post = t.mock.method(axios, 'post', async () => {
    throw { isAxiosError: true, response: { status: 503 } };
  });

  await assert.rejects(processWriteGrading(message), WritingModelBusyError);
  assert.equal(post.mock.callCount(), 1);
  assert.equal(update.mock.callCount(), 0);
  assert.equal(disconnect.mock.callCount(), 1);
});

test('the local model client does not try another endpoint after an HTTP error', async (t) => {
  const post = t.mock.method(axios, 'post', async () => {
    throw { isAxiosError: true, response: { status: 302 } };
  });
  await assert.rejects(createLocalLLMService().chatcompletion('prompt'), /302/);
  assert.equal(post.mock.callCount(), 1);
});

test('incomplete and out-of-range Writing rubrics are rejected', () => {
  assert.throws(() => parseWritingResult(JSON.stringify({ taskAchievement: result.taskAchievement })), /coherenceAndCohesion/);
  assert.throws(() => parseWritingResult(JSON.stringify({
    ...result,
    taskAchievement: { score: 9.5, comment: 'Invalid' },
  })), /taskAchievement/);
});
