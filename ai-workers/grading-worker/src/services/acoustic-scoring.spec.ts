import assert from 'node:assert/strict';
import test from 'node:test';
import axios from 'axios';
import { buildSpeakingFeedback, getAcousticScores } from './acoustic-scoring';

const transcript = 'Sample audio transcript.';
const result = {
  coherence: { score: 5, comment: 'The answers follow a coherent sequence.' },
  lexicalResource: { score: 6, comment: 'Vocabulary feedback' },
  grammaticalRangeAndAccuracy: { score: 7, comment: 'Grammar feedback' },
  pronunciation: { score: 9, comment: 'Invented by the transcript model' },
  generalFeedback: 'General feedback',
  detailedCorrections: [{ original: '', suggestion: '', explanation: '', criterion: 'P' as const }],
};

test('submits multipart audio and blends acoustic fluency with transcript coherence', async (t) => {
  const wav = Buffer.from('RIFF1234WAVEsample');
  const mock = t.mock.method(axios, 'post', async (url: string, form: FormData, options: { timeout: number }) => {
    assert.equal(url, 'http://acoustic.test/api/v1/score-speaking-acoustic');
    assert.ok(options.timeout > 0);
    assert.equal(form.get('transcript'), transcript);
    const file = form.get('file') as File;
    assert.equal(file.name, 'audio.wav');
    assert.equal(file.type, 'audio/wav');
    assert.deepEqual(Buffer.from(await file.arrayBuffer()), wav);
    return { data: { pronunciationBand: 7.5, fluencyBand: 8.5, diagnostics: ['Measured observation'] } };
  });
  const evidence = await getAcousticScores('https://recording.test', transcript, wav, 'http://acoustic.test/');
  assert.equal(mock.mock.callCount(), 1);
  const feedback = buildSpeakingFeedback(result, evidence);
  assert.equal(feedback.aiOverallScore, 7);
  assert.equal(feedback.aiDetailedFeedback.scoreBasis, 'acoustic_and_transcript');
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.score, 7.5);
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.acousticFluencyScore, 8.5);
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.coherenceScore, 5);
  assert.equal(feedback.aiDetailedFeedback.pronunciation?.score, 7.5);
  assert.match(feedback.aiDetailedFeedback.pronunciation?.comment ?? '', /Measured observation/);
  assert.deepEqual(feedback.aiDetailedFeedback.detailedCorrections, []);
});

test('times out gracefully and excludes invented pronunciation from transcript-only score', async (t) => {
  t.mock.method(axios, 'post', async () => { throw new Error('Request timed out'); });
  const evidence = await getAcousticScores('https://recording.test', transcript, Buffer.from('audio'), 'http://acoustic.test');
  assert.equal(evidence, null);
  const feedback = buildSpeakingFeedback(result, evidence);
  assert.equal(feedback.aiOverallScore, 6);
  assert.equal(feedback.aiDetailedFeedback.scoreBasis, 'transcript_only');
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.score, 5);
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.acousticFluencyScore, null);
  assert.equal(feedback.aiDetailedFeedback.fluencyAndCoherence.coherenceScore, 5);
  assert.equal(feedback.aiDetailedFeedback.pronunciation, null);
});

test('rejects an invalid coherence score before blending it with acoustic fluency', () => {
  assert.throws(
    () => buildSpeakingFeedback({ ...result, coherence: { ...result.coherence, score: 10 } }, {
      pronunciationBand: 7.5,
      fluencyBand: 6.5,
      diagnostics: [],
    }),
    /Invalid Speaking coherence score/,
  );
});

test('rejects invalid acoustic bands and skips an unconfigured endpoint', async (t) => {
  const mock = t.mock.method(axios, 'post', async () => ({
    data: { pronunciationBand: -1, fluencyBand: 6.5 },
  }));
  assert.equal(await getAcousticScores('https://recording.test', transcript, Buffer.from('audio'), 'http://acoustic.test'), null);
  assert.equal(await getAcousticScores('https://recording.test', transcript, undefined, ''), null);
  assert.equal(mock.mock.callCount(), 1);
});
