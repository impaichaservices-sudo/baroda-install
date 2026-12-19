import { Inject, Injectable, Logger, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';
import { lt } from 'drizzle-orm';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { DB, Database } from '../../database/database.module';
import { likes, notifications, refreshTokens } from '../../database/schema';

/**
 * Purge automatique toutes les heures : cœurs non réciproques expirés, notifications expirées,
 * sessions expirées. C'est ce qui garantit que rien ne devient un historique.
 */
@Injectable()
export class PurgeService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger('Purge');
  private timer?: NodeJS.Timeout;

  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  onModuleInit(): void {
    if (this.config.nodeEnv === 'test') return;
    this.timer = setInterval(() => this.purge().catch((e) => this.logger.error(e)), 3_600_000);
    this.timer.unref();
  }

  onApplicationShutdown(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async purge(): Promise<{ likes: number; notifications: number; sessions: number }> {
    const now = new Date();
    const l = await this.db.delete(likes).where(lt(likes.expiresAt, now)).returning({ x: likes.fromUser });
    const n = await this.db.delete(notifications).where(lt(notifications.expiresAt, now)).returning({ x: notifications.id });
    const s = await this.db.delete(refreshTokens).where(lt(refreshTokens.expiresAt, now)).returning({ x: refreshTokens.id });
    return { likes: l.length, notifications: n.length, sessions: s.length };
  }
}
