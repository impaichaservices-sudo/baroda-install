import { Global, Inject, Injectable, Module } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';

type Counter = 'signups' | 'mutualConnections' | 'calls' | 'callSeconds';
const COLUMNS: Record<Counter, string> = { signups: 'signups', mutualConnections: 'mutual_connections', calls: 'calls', callSeconds: 'call_seconds' };

/**
 * Compteurs agrégés par jour (fuseau Africa/Bamako) pour le tableau de bord du Super Admin.
 * Aucun identifiant d'utilisateur n'est enregistré : seulement des totaux.
 */
@Injectable()
export class StatsService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async increment(counter: Counter, by = 1): Promise<void> {
    const column = sql.identifier(COLUMNS[counter]);
    await this.db.execute(sql`
      INSERT INTO daily_stats (day, ${column})
      VALUES ((now() AT TIME ZONE 'Africa/Bamako')::date, ${by})
      ON CONFLICT (day) DO UPDATE SET ${column} = daily_stats.${column} + ${by}`);
  }
}

@Global()
@Module({ providers: [StatsService], exports: [StatsService] })
export class StatsModule {}
