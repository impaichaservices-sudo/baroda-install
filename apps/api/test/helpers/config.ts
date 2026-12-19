import { randomBytes } from 'node:crypto';
import { AppConfig } from '../../src/config/configuration';

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/baroda_test';

export const TEST_REDIS_URL = process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15';

export function testConfig(): AppConfig {
  return {
    nodeEnv: 'test',
    port: 0,
    databaseUrl: TEST_DATABASE_URL,
    redisUrl: TEST_REDIS_URL,
    jwtAccessSecret: 'test-access-secret-at-least-32-characters!!',
    phoneHashKey: 'test-phone-hash-key-at-least-32-characters!!',
    dataEncryptionKey: randomBytes(32),
    accessTokenTtlSeconds: 900,
    refreshTokenTtlDays: 60,
    // LiveKit injoignable en test : les appels à son API sont « au mieux » et ne bloquent rien.
    livekit: { url: 'ws://127.0.0.1:1', apiKey: 'test-key', apiSecret: 'test-secret-at-least-32-characters-long!' },
    ringTimeoutMs: 1500,
  };
}
