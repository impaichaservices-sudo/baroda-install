/** Applique les migrations SQL du dossier drizzle/ (générées par `npm run db:generate`). */
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';

export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new Pool({ connectionString: databaseUrl });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.join(__dirname, '..', '..', 'drizzle') });
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  runMigrations(process.env.DATABASE_URL ?? '')
    .then(() => console.log('Migrations appliquées.'))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    });
}
