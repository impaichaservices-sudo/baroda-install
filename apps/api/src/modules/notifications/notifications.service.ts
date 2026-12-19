import { Controller, Get, HttpCode, Inject, Injectable, Post, UseGuards } from '@nestjs/common';
import { and, desc, eq, gt, isNull } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';
import { notifications } from '../../database/schema';
import { SettingsService } from '../../common/settings.service';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';

export type NotificationType = 'mutual_connection' | 'new_profiles' | 'security' | 'app_update';

/**
 * Notifications dans l'application. Elles expirent automatiquement (7 jours par défaut) et ne contiennent
 * jamais de contenu d'appel. Les notifications push (FCM/APNs) arrivent en phase 5.
 */
@Injectable()
export class NotificationsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly settings: SettingsService,
  ) {}

  async create(
    userId: string,
    type: NotificationType,
    payload: Record<string, unknown>,
    db: Pick<Database, 'insert'> = this.db,
  ): Promise<void> {
    const { notificationRetentionDays } = await this.settings.retention();
    await db.insert(notifications).values({
      userId,
      type,
      payload,
      expiresAt: new Date(Date.now() + notificationRetentionDays * 86_400_000),
    });
  }

  list(userId: string) {
    return this.db
      .select({
        id: notifications.id,
        type: notifications.type,
        payload: notifications.payload,
        createdAt: notifications.createdAt,
        read: notifications.readAt,
      })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), gt(notifications.expiresAt, new Date())))
      .orderBy(desc(notifications.createdAt))
      .limit(50)
      .then((rows) => rows.map((r) => ({ ...r, read: r.read !== null })));
  }

  async markAllRead(userId: string): Promise<void> {
    await this.db
      .update(notifications)
      .set({ readAt: new Date() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
  }
}

@Controller('notifications')
@UseGuards(AuthGuard)
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.notifications.list(auth.userId);
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@CurrentAuth() auth: AuthContext) {
    await this.notifications.markAllRead(auth.userId);
  }
}
