import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DB, Database } from '../database/database.module';
import { settings } from '../database/schema';
import { RETENTION_SETTINGS } from '../database/seed-data';

export type Retention = typeof RETENTION_SETTINGS;

/**
 * Réglages modifiables par le Super Admin (table settings), avec un cache d'une minute.
 * Valeurs par défaut : celles du document d'architecture.
 */
@Injectable()
export class SettingsService {
  private cache = new Map<string, { value: unknown; at: number }>();

  constructor(@Inject(DB) private readonly db: Database) {}

  async retention(): Promise<Retention> {
    return { ...RETENTION_SETTINGS, ...((await this.get('retention')) as Partial<Retention> | null) };
  }

  async get(key: string): Promise<unknown> {
    const hit = this.cache.get(key);
    if (hit && Date.now() - hit.at < 60_000) return hit.value;
    const [row] = await this.db.select().from(settings).where(eq(settings.key, key));
    const value = row?.value ?? null;
    this.cache.set(key, { value, at: Date.now() });
    return value;
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.db.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } });
    this.cache.delete(key);
  }
}

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}
