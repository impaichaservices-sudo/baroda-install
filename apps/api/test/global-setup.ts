/**
 * Prépare une base PostgreSQL de test vierge : schéma recréé, migrations appliquées, catalogue chargé.
 * Base utilisée : TEST_DATABASE_URL (par défaut postgres://postgres@localhost:5432/baroda_test).
 * ATTENTION : cette base et la base Redis TEST_REDIS_URL (n° 15 par défaut) sont entièrement effacées à chaque lancement des tests.
 */
import { drizzle } from 'drizzle-orm/node-postgres';
import Redis from 'ioredis';
import { Pool } from 'pg';
import { runMigrations } from '../src/database/migrate';
import * as schema from '../src/database/schema';
import { seed } from '../src/database/seed';
import { TEST_DATABASE_URL, TEST_REDIS_URL } from './helpers/config';

export default async function globalSetup(): Promise<void> {
  if (!/test/.test(TEST_DATABASE_URL)) {
    throw new Error('Par sécurité, TEST_DATABASE_URL doit contenir « test » dans son nom.');
  }
  const pool = new Pool({ connectionString: TEST_DATABASE_URL });
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;');
  await pool.end();
  await runMigrations(TEST_DATABASE_URL);
  const seedPool = new Pool({ connectionString: TEST_DATABASE_URL });
  await seed(drizzle(seedPool, { schema }));
  await seedPool.end();
  const redis = new Redis(TEST_REDIS_URL);
  await redis.flushdb();
  await redis.quit();
}
