import { EventEmitter } from 'node:events';
import { Logger } from '@nestjs/common';
import Keyv, { type KeyvStoreAdapter } from 'keyv';
import { createClient, type RedisClientType } from 'redis';

const logger = new Logger('RedisKeyvStore');

export function resolveRedisUrls(): string[] {
  const urls: string[] = [];
  if (process.env.REDIS_URL?.trim()) {
    urls.push(process.env.REDIS_URL.trim());
  }
  const host = process.env.REDIS_HOST?.trim();
  const port = process.env.REDIS_PORT?.trim();
  if (host && port) {
    urls.push(`redis://${host}:${port}`);
  }
  // Local dev Docker maps Redis 6379 -> host 127.0.0.1:6380 (see docker-compose.yml).
  if (!urls.includes('redis://127.0.0.1:6380')) {
    urls.push('redis://127.0.0.1:6380');
  }
  return urls;
}

class RedisKeyvStore extends EventEmitter implements KeyvStoreAdapter {
  opts: Record<string, unknown> = {};
  namespace?: string;
  private client: RedisClientType | null = null;
  private connectPromise: Promise<RedisClientType | null> | null = null;
  private readonly fallback = new Map<string, { value: string; expiresAt?: number }>();

  constructor(private readonly candidateUrls: string[]) {
    super();
  }

  private async getClient(): Promise<RedisClientType | null> {
    if (this.client?.isReady) return this.client;
    if (this.connectPromise) return this.connectPromise;

    this.connectPromise = (async () => {
      for (const url of this.candidateUrls) {
        const candidate = createClient({
          url,
          socket: {
            connectTimeout: 2000,
            reconnectStrategy: false,
          },
        });
        candidate.on('error', () => {
          // Handled via connection try/catch and fallback store.
        });
        try {
          await candidate.connect();
          this.client = candidate as RedisClientType;
          logger.log(`Connected NestJS cache to Redis at ${url}`);
          return this.client;
        } catch {
          try {
            await candidate.disconnect();
          } catch {
            // ignore disconnect errors
          }
        }
      }
      logger.warn('Redis unavailable; NestJS cache falling back to in-memory store.');
      return null;
    })();

    try {
      return await this.connectPromise;
    } finally {
      this.connectPromise = null;
    }
  }

  async get<T>(key: string): Promise<T | undefined> {
    const client = await this.getClient();
    if (client) {
      const value = await client.get(key);
      return (value ?? undefined) as T | undefined;
    }
    const entry = this.fallback.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt && entry.expiresAt <= Date.now()) {
      this.fallback.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  async set(key: string, value: unknown, ttl?: number): Promise<boolean> {
    const serialized = typeof value === 'string' ? value : JSON.stringify(value);
    const client = await this.getClient();
    if (client) {
      if (typeof ttl === 'number' && ttl > 0) {
        await client.set(key, serialized, { PX: Math.round(ttl) });
      } else {
        await client.set(key, serialized);
      }
      return true;
    }
    this.fallback.set(key, {
      value: serialized,
      expiresAt: typeof ttl === 'number' && ttl > 0 ? Date.now() + ttl : undefined,
    });
    return true;
  }

  async delete(key: string): Promise<boolean> {
    const client = await this.getClient();
    if (client) {
      const deleted = await client.del(key);
      return deleted > 0;
    }
    return this.fallback.delete(key);
  }

  async clear(): Promise<void> {
    const client = await this.getClient();
    if (client) {
      await client.flushDb();
    }
    this.fallback.clear();
  }
}

export function createRedisKeyvStore(): Keyv {
  const adapter = new RedisKeyvStore(resolveRedisUrls());
  return new Keyv({
    store: adapter,
    useKeyPrefix: false,
    deserialize: (raw: string) => {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        'value' in parsed &&
        'expires' in parsed
      ) {
        return parsed;
      }
      // Support raw JSON written directly to Redis by external AI workers (e.g. moderation-worker).
      return { value: parsed, expires: null };
    },
  });
}
