/**
 * Crée le premier Super Admin (à lancer une seule fois sur le serveur) :
 *   npm run admin:create -- proprietaire@exemple.ml
 * Le mot de passe provisoire est affiché une seule fois. À la première connexion au panneau,
 * la double authentification est configurée avec une application d'authentification.
 */
import { randomBytes, scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from '../database/schema';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

async function main() {
  const email = (process.argv[2] ?? '').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    throw new Error('Usage : npm run admin:create -- adresse@exemple.ml');
  }
  const password = randomBytes(12).toString('base64url');
  const salt = randomBytes(16);
  const hash = `scrypt.${salt.toString('base64url')}.${(await scryptAsync(password, salt, 32)).toString('base64url')}`;
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  try {
    await drizzle(pool, { schema }).insert(schema.admins).values({ email, passwordHash: hash, role: 'super_admin' });
    console.log(`Super Admin créé : ${email}`);
    console.log(`Mot de passe provisoire (affiché une seule fois) : ${password}`);
    console.log('Changez-le après la première connexion.');
  } finally {
    await pool.end();
  }
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exitCode = 1;
});
