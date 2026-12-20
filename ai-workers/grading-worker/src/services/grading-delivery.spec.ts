import assert from 'node:assert/strict';
import test from 'node:test';
import { processGradingDelivery } from './grading-delivery';

test('redelivery repairs interrupted aggregation without grading the submission again', async () => {
  let pending = true;
  let gradingRuns = 0;
  let aggregations = 0;
  const run = () => processGradingDelivery(
    async () => pending,
    async () => {
      gradingRuns++;
      pending = false;
    },
    async () => {
      if (++aggregations === 1) throw new Error('temporary database failure');
    },
  );

  await assert.rejects(run(), /temporary database failure/);
  await run();
  assert.equal(gradingRuns, 1);
  assert.equal(aggregations, 2);
});
