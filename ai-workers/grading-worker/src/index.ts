import http from 'http';
import axios from 'axios';
import { setTimeout as delay } from 'node:timers/promises';
import { createNeonService } from './services/neon.service';
import { processGradingDelivery } from './services/grading-delivery';
import { createLocalLLMService } from './services/local-llm.service';
import type { ConsumeMessage } from 'amqplib';
import { setupRabbitMQ, publishMessage } from '@ai-workers/shared';
import { EXCHANGES, QUEUES, ROUTING_KEYS } from '@ai-workers/shared/types/messages';
import { processWriteGrading } from './handlers/write.handler';
import { processSpeakGrading } from './handlers/speak.handler';
import { processSpeakGradingWithPool, initializeGradingPool, getGradingPoolStats, isGradingPoolInitialized } from './handlers/grading-pool.handler';
import { GradingWriteMessage, GradingSpeakMessage } from '@ai-workers/shared/types/messages';
import { setRabbitMQStatus, getHealthStatus, getUptime, calculatePoolHealthSummary, getPoolRecommendations } from '@ai-workers/shared';

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://guest:guest@localhost:5672';
const USE_POOL = process.env.USE_GRADING_POOL === 'true';

const PORT = parseInt(process.env.PORT || '3001', 10);

let isShuttingDown = false;

const healthServer = http.createServer((req, res) => {
  const url = req.url || '';

  if (url === '/health' && req.method === 'GET') {
    const health = getHealthStatus();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      ...health,
      uptime: getUptime(),
    }));
    return;
  }

  if (url === '/ready' && req.method === 'GET') {
    const health = getHealthStatus();
    const isReady = health.rabbitmq === 'connected';

    if (USE_POOL && isGradingPoolInitialized()) {
      const poolStats = getGradingPoolStats();
      res.writeHead(isReady ? 200 : 503, { 'Content-Type': 'application/json' });

      if (poolStats) {
        const summary = calculatePoolHealthSummary('grading', poolStats, poolStats.keysHealth);
        const recommendations = getPoolRecommendations(poolStats);
        res.end(JSON.stringify({
          ready: isReady,
          status: summary.isHealthy ? 'ok' : 'degraded',
          pool: summary,
          recommendations,
          timestamp: new Date().toISOString(),
        }));
      } else {
        res.end(JSON.stringify({
          ready: isReady,
          status: isReady ? 'ok' : 'degraded',
          timestamp: new Date().toISOString(),
        }));
      }
    } else {
      res.writeHead(isReady ? 200 : 503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        ready: isReady,
        status: isReady ? 'ok' : 'degraded',
        timestamp: new Date().toISOString(),
      }));
    }
    return;
  }

  if (url === '/metrics' && req.method === 'GET') {
    const health = getHealthStatus();

    if (USE_POOL && isGradingPoolInitialized()) {
      const poolStats = getGradingPoolStats();
      res.writeHead(200, { 'Content-Type': 'application/json' });

      if (poolStats) {
        res.end(JSON.stringify({
          timestamp: new Date().toISOString(),
          uptime: getUptime(),
          rabbitmq: health.rabbitmq,
          pool: {
            totalKeys: poolStats.totalKeys,
            healthyKeys: poolStats.healthyKeys,
            disabledKeys: poolStats.disabledKeys,
            quotaUsedPercent: poolStats.totalQuotaLimit > 0
              ? Math.round((poolStats.totalQuotaUsed / poolStats.totalQuotaLimit) * 100)
              : 0,
            keysHealth: poolStats.keysHealth.map(k => ({
              name: k.name,
              isHealthy: k.isHealthy,
              quotaRemainingPercent: k.quotaRemainingPercent,
              consecutiveFailures: k.consecutiveFailures,
            })),
          },
        }));
      } else {
        res.end(JSON.stringify({
          timestamp: new Date().toISOString(),
          uptime: getUptime(),
          rabbitmq: health.rabbitmq,
          pool: null,
        }));
      }
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        timestamp: new Date().toISOString(),
        uptime: getUptime(),
        rabbitmq: health.rabbitmq,
        pool: null,
      }));
    }
    return;
  }

  res.writeHead(404);
  res.end();
});

healthServer.listen(PORT, () => {
  console.log(`Health server listening on port ${PORT}`);
});

async function main() {
  console.log('🚀 Starting Grading Worker...');
  console.log(`USE_GRADING_POOL: ${USE_POOL}`);

  if (USE_POOL) {
    const apiKeys = [
      { apiKey: process.env.GROQ_API_KEY_4 || process.env.GROQ_API_KEY || '', name: 'grading-key-1' },
      { apiKey: process.env.GROQ_API_KEY_5 || '', name: 'grading-key-2' },
      { apiKey: process.env.GROQ_API_KEY_6 || '', name: 'grading-key-3' },
    ].filter(k => k.apiKey);

    if (apiKeys.length > 0) {
      initializeGradingPool({ apiKeys });
      console.log('✅ Grading AI Pool initialized');
    } else {
      console.warn('⚠️ USE_GRADING_POOL=true but no API keys found, falling back to legacy mode');
    }
  }

  const { conn, channel } = await setupRabbitMQ(RABBITMQ_URL);
  console.log('✅ Connected to RabbitMQ');

  await channel.prefetch(8);
  const writingChannel = await conn.createChannel();
  await writingChannel.prefetch(1);
  const neon = createNeonService();

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.log(`\n${signal} received. Finishing current task...`);

    try {
      await writingChannel.close();
      await channel.close();
      await conn.close();
      await neon.disconnect();
      console.log('RabbitMQ connection closed gracefully');
    } catch (err) {
      console.error('Error closing RabbitMQ:', err);
    }

    process.exit(0);
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  const speakHandler = USE_POOL && isGradingPoolInitialized() ? processSpeakGradingWithPool : processSpeakGrading;

  const writingModel = createLocalLLMService();
  async function consumeWritingWhenReady() {
    console.log('Waiting for the local Writing model before consuming Writing submissions');
    while (!isShuttingDown) {
      if (await writingModel.isReady()) break;
      await delay(5000);
    }
    if (isShuttingDown) return;

    await writingChannel.consume(QUEUES.GRADING_WRITE, async (msg: ConsumeMessage | null) => {
      if (!msg || isShuttingDown) return;

      try {
        const content = JSON.parse(msg.content.toString()) as GradingWriteMessage;
        console.log(`📝 Processing writing submission: ${content.submissionId}`);

        await processGradingDelivery(
          () => neon.isWritingGradingPending(content.submissionId, content.submissionText, content.gradingRevision),
          () => processWriteGrading(content),
          () => neon.aggregateTestResultIfReady(content.submissionId),
        );

        writingChannel.ack(msg);
        console.log(`✅ Write grading completed: ${content.submissionId}`);
      } catch (error) {
        console.error('❌ Write grading failed:', error);
        // Malformed messages belong in the dead-letter queue. Operational failures
        // can be retried without regrading an already terminal submission.
        if (!(error instanceof SyntaxError)) await delay(5_000);
        if (!isShuttingDown) writingChannel.nack(msg, false, !(error instanceof SyntaxError));
      }
    });
    console.log('Listening for Writing submissions');
  }
  void consumeWritingWhenReady().catch(error => {
    if (!isShuttingDown) {
      console.error('Failed to start the Writing consumer:', error);
      process.exit(1);
    }
  });

  await channel.consume(QUEUES.GRADING_SPEAK, async (msg: ConsumeMessage | null) => {
    if (!msg || isShuttingDown) return;

    try {
      const content = JSON.parse(msg.content.toString()) as GradingSpeakMessage;
      console.log(`🎤 Processing speaking submission: ${content.submissionId}`);

      await processGradingDelivery(
        () => neon.isSpeakingGradingPending(content.submissionId, content.gradingRevision),
        () => speakHandler(content, channel),
        () => neon.aggregateSpeakingTestResultIfReady(content.submissionId),
      );

      channel.ack(msg);
      console.log(`✅ Speak grading completed: ${content.submissionId}`);
    } catch (error) {
      console.error('❌ Speak grading failed:', error);
      // Malformed messages belong in the dead-letter queue. Operational failures
      // can be retried without regrading an already terminal submission.
      if (!(error instanceof SyntaxError)) await delay(5_000);
      if (!isShuttingDown) channel.nack(msg, false, !(error instanceof SyntaxError));
    }
  });

  await channel.consume(QUEUES.GRADING_TRACK_PERF, async (msg: ConsumeMessage | null) => {
    if (!msg || isShuttingDown) return;
    try {
      const { idUser, idTestResult, skillType } = JSON.parse(msg.content.toString());
      const mainAppUrl = process.env.MAIN_APP_URL || 'http://localhost:3000';
      const internalSecret = process.env.INTERNAL_API_SECRET || process.env.AI_MICROSERVICE_SECRET;
      await axios.post(
        `${mainAppUrl}/question-type-performance/track-from-worker`,
        { idUser, idTestResult, skillType },
        { headers: { 'x-internal-secret': internalSecret }, timeout: 10_000 },
      );
      channel.ack(msg);
    } catch (error) {
      const status = axios.isAxiosError(error) ? error.response?.status : undefined;
      const retry = !(error instanceof SyntaxError) && (!status || status === 409 || status >= 500);
      console.error('Performance tracking failed:', status ?? (error as Error).message);
      if (retry) await delay(5_000);
      if (!isShuttingDown) channel.nack(msg, false, retry);
    }
  });

  conn.on('close', () => {
    console.error('RabbitMQ connection closed');
    setRabbitMQStatus(false);
    process.exit(1);
  });

  setRabbitMQStatus(true);
  console.log('👂 Waiting for grading tasks...');
}

main().catch((err) => {
  console.error('Failed to start worker:', err);
  process.exit(1);
});
