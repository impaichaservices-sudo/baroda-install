/**
 * Remplit (ou complète) le catalogue. Peut être relancé sans risque : rien n'est dupliqué
 * et les modifications faites ensuite par l'administrateur ne sont pas écrasées.
 */
import { eq as sqlEq } from 'drizzle-orm';
import { drizzle, NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';
import {
  APP_VERSIONS,
  CONNECTION_TYPES,
  COUNTRIES,
  INTEREST_CATALOG,
  PLANS,
  RETENTION_SETTINGS,
} from './seed-data';

export async function seed(db: NodePgDatabase<typeof schema>): Promise<void> {
  await db.insert(schema.countries).values(COUNTRIES).onConflictDoNothing();

  for (const [i, cat] of INTEREST_CATALOG.entries()) {
    await db
      .insert(schema.interestCategories)
      .values({ slug: cat.slug, name: cat.name, sort: i })
      .onConflictDoNothing();
    const [row] = await db
      .select({ id: schema.interestCategories.id })
      .from(schema.interestCategories)
      .where(sqlEq(schema.interestCategories.slug, cat.slug));
    await db
      .insert(schema.interests)
      .values(cat.interests.map(([slug, name], j) => ({ slug, name, categoryId: row.id, sort: j })))
      .onConflictDoNothing();
  }

  await db
    .insert(schema.connectionTypes)
    .values(CONNECTION_TYPES.map(([slug, name], i) => ({ slug, name, sort: i })))
    .onConflictDoNothing();
  await db.insert(schema.plans).values(PLANS).onConflictDoNothing();
  await db.insert(schema.appVersions).values(APP_VERSIONS).onConflictDoNothing();
  await db.insert(schema.settings).values({ key: 'retention', value: RETENTION_SETTINGS }).onConflictDoNothing();
}


if (require.main === module) {
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  seed(drizzle(pool, { schema }))
    .then(() => console.log('Catalogue BARODA en place.'))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
