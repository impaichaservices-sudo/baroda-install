import { INestApplication } from '@nestjs/common';
import { randomInt, randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import request from 'supertest';
import { createApp } from '../../src/app.factory';
import { TEST_DATABASE_URL, testConfig } from './config';

export interface TestApp {
  app: INestApplication;
  pool: Pool;
  close(): Promise<void>;
}

export async function startApp(config = testConfig()): Promise<TestApp> {
  const app = await createApp(config);
  await app.init();
  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  return {
    app,
    pool,
    async close() {
      await pool.end();
      await app.close();
    },
  };
}

let ipCounter = 0;
/** Chaque appel simule une adresse IP différente, pour ne pas déclencher la limitation de débit par erreur. */
export function freshIp(): string {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
}

/** Numéro malien unique à 8 chiffres pour chaque utilisateur de test. */
export function randomMaliNumber(): string {
  return `7${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
}

export interface TestUser {
  id: string;
  phone: string;
  installationId: string;
  accessToken: string;
  refreshToken: string;
  recoveryCode: string;
}

export async function registerUser(app: INestApplication, overrides: Record<string, unknown> = {}): Promise<TestUser> {
  const phone = randomMaliNumber();
  const installationId = randomUUID();
  const res = await request(app.getHttpServer())
    .post('/v1/auth/register')
    .set('X-Forwarded-For', freshIp())
    .send({ countryCode: 'ML', phoneNumber: phone, adultDeclaration: true, installationId, platform: 'android', ...overrides })
    .expect(201);
  return {
    id: res.body.user.id,
    phone,
    installationId,
    accessToken: res.body.accessToken,
    refreshToken: res.body.refreshToken,
    recoveryCode: res.body.recoveryCode,
  };
}

/** Inscrit un utilisateur et complète son profil (pseudonyme, 3 centres d'intérêt, 1 type de connexion). */
export async function registerCompleteUser(
  app: INestApplication,
  pseudonym: string,
  interestIds: number[],
  typeIds: number[],
  profile: Record<string, unknown> = {},
): Promise<TestUser> {
  const user = await registerUser(app);
  const api = request(app.getHttpServer());
  await api.patch('/v1/me/profile').set(auth(user)).send({ pseudonym, ...profile }).expect(200);
  await api.put('/v1/me/interests').set(auth(user)).send({ interestIds }).expect(200);
  const res = await api.put('/v1/me/connection-types').set(auth(user)).send({ typeIds }).expect(200);
  expect(res.body.onboardingComplete).toBe(true);
  return user;
}

export function auth(user: { accessToken: string }) {
  return { Authorization: `Bearer ${user.accessToken}`, 'X-Forwarded-For': freshIp() };
}

/** Parcourt toute une réponse JSON et renvoie chaque clé rencontrée, à toute profondeur. */
export function allKeys(value: unknown, acc: Set<string> = new Set()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => allKeys(v, acc));
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      acc.add(k);
      allKeys(v, acc);
    }
  }
  return acc;
}
