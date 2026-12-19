import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { and, count, desc, eq, inArray, isNull, or, sql, SQL } from 'drizzle-orm';
import { CryptoService } from '../../common/crypto.service';
import { toE164 } from '../../common/phone';
import { DB, Database } from '../../database/database.module';
import {
  connections,
  countries,
  dailyStats,
  devices,
  profiles,
  refreshTokens,
  reports,
  reportStatus,
  users,
} from '../../database/schema';
import { AdminContext, AdminGuard, CurrentAdmin, Roles } from './admin.guard';
import { AuditService } from './audit.service';
import { CallsService } from '../calls/calls.service';
import { RealtimeService } from '../realtime/realtime.gateway';

export class UsersQuery {
  @IsOptional() @IsString() @MaxLength(20) q?: string;
  /** Recherche exacte par numéro (pour l'assistance) : le numéro n'est jamais renvoyé, seulement le compte trouvé. */
  @IsOptional() @IsString() @MaxLength(20) phone?: string;
  @IsOptional() @IsIn(['active', 'suspended']) status?: 'active' | 'suspended';
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() hold?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

export class UpdateUserDto {
  @IsOptional() @IsIn(['active', 'suspended']) status?: 'active' | 'suspended';
  @IsOptional() @IsBoolean() moderationHold?: boolean;
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

export class ReportsQuery {
  @IsOptional() @IsIn(reportStatus.enumValues) status?: (typeof reportStatus.enumValues)[number];
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}

export class UpdateReportDto {
  @IsIn(reportStatus.enumValues) status: (typeof reportStatus.enumValues)[number];
  /** Remettre le profil dans la découverte si plus aucun signalement n'est ouvert contre lui. */
  @IsOptional() @IsBoolean() releaseHold?: boolean;
}

export class StatsQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(7) @Max(365) days?: number;
}

const PAGE = 50;

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminUsersController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
    private readonly calls: CallsService,
    private readonly realtime: RealtimeService,
  ) {}

  /** Tableau de bord : totaux et séries journalières. Aucune donnée individuelle d'appel. */
  @Get('stats')
  @Roles('admin', 'moderator', 'support')
  async stats(@Query() q: StatsQuery) {
    const days = q.days ?? 30;
    const [[registered], [active7], [mutual], [openReports], [held], series] = await Promise.all([
      this.db.select({ n: count() }).from(users),
      this.db
        .select({ n: sql<number>`count(distinct ${refreshTokens.userId})`.mapWith(Number) })
        .from(refreshTokens)
        .where(sql`${refreshTokens.createdAt} > now() - interval '7 days'`),
      this.db.select({ n: count() }).from(connections),
      this.db.select({ n: count() }).from(reports).where(inArray(reports.status, ['open', 'in_review'])),
      this.db.select({ n: count() }).from(users).where(eq(users.moderationHold, true)),
      this.db
        .select()
        .from(dailyStats)
        .where(sql`${dailyStats.day} > (now() AT TIME ZONE 'Africa/Bamako')::date - ${days}::int`)
        .orderBy(dailyStats.day),
    ]);
    return {
      registeredUsers: registered.n,
      activeUsers7d: active7.n,
      mutualConnections: mutual.n,
      openReports: openReports.n,
      profilesOnHold: held.n,
      daily: series.map((d) => ({
        day: d.day,
        signups: d.signups,
        mutualConnections: d.mutualConnections,
        calls: d.calls,
        callMinutes: Math.round(Number(d.callSeconds) / 60),
      })),
    };
  }

  @Get('users')
  @Roles('admin', 'moderator', 'support')
  async listUsers(@Query() q: UsersQuery) {
    const where: SQL[] = [];
    if (q.q) where.push(sql`${profiles.pseudonymLower} LIKE ${`%${q.q.toLowerCase().replace(/[%_]/g, '')}%`}`);
    if (q.status) where.push(eq(users.status, q.status));
    if (q.hold !== undefined) where.push(eq(users.moderationHold, q.hold));
    if (q.phone) {
      const [ml] = await this.db.select().from(countries).where(eq(countries.code, 'ML'));
      const e164 = ml ? toE164(q.phone, ml) : null;
      if (!e164) return { items: [], page: 1 };
      where.push(eq(users.phoneHash, this.crypto.phoneHash(e164)));
    }
    const page = q.page ?? 1;
    const openReports = sql<number>`(SELECT count(*) FROM reports r WHERE r.reported_id = ${users.id} AND r.status IN ('open','in_review'))`.mapWith(
      Number,
    );
    const items = await this.db
      .select({
        id: users.id,
        pseudonym: profiles.pseudonym,
        status: users.status,
        moderationHold: users.moderationHold,
        profileComplete: sql<boolean>`${profiles.completedAt} IS NOT NULL`,
        createdAt: users.createdAt,
        openReports,
      })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(where.length ? and(...where) : undefined)
      .orderBy(desc(users.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    return { items, page };
  }

  /** Fiche d'un utilisateur : profil public, statut, signalements reçus. Jamais de numéro, d'âge ni d'appel. */
  @Get('users/:id')
  @Roles('admin', 'moderator', 'support')
  async getUser(@Param('id', ParseUUIDPipe) id: string) {
    const [row] = await this.db
      .select({ user: users, profile: profiles })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(eq(users.id, id));
    if (!row) throw new NotFoundException();
    const [[contactsCount], received] = await Promise.all([
      this.db
        .select({ n: count() })
        .from(connections)
        .where(or(eq(connections.userA, id), eq(connections.userB, id))),
      this.db
        .select({ id: reports.id, reason: reports.reason, description: reports.description, status: reports.status, priority: reports.priority, createdAt: reports.createdAt })
        .from(reports)
        .where(eq(reports.reportedId, id))
        .orderBy(desc(reports.createdAt))
        .limit(50),
    ]);
    const p = row.profile;
    return {
      id,
      status: row.user.status,
      moderationHold: row.user.moderationHold,
      plan: row.user.planCode,
      countryCode: row.user.countryCode,
      createdAt: row.user.createdAt,
      profile: {
        pseudonym: p.pseudonym,
        avatarPreset: p.avatarPreset,
        bio: p.bio,
        languages: p.languages,
        complete: p.completedAt !== null,
        discoverable: p.discoverable,
      },
      contactsCount: contactsCount.n,
      reportsReceived: received,
    };
  }

  /** Suspendre ferme immédiatement toutes les sessions de l'utilisateur. */
  @Patch('users/:id')
  @Roles('admin', 'moderator')
  async updateUser(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateUserDto,
  ) {
    const patch: Partial<typeof users.$inferInsert> = { updatedAt: new Date() };
    if (dto.status) patch.status = dto.status;
    if (dto.moderationHold !== undefined) patch.moderationHold = dto.moderationHold;
    const updated = await this.db.update(users).set(patch).where(eq(users.id, id)).returning({ id: users.id });
    if (updated.length === 0) throw new NotFoundException();
    if (dto.status === 'suspended') {
      await this.db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.userId, id), isNull(refreshTokens.revokedAt)));
      await this.calls.endAllFor(id);
      this.realtime.disconnectUser(id);
    }
    await this.audit.log(admin.adminId, 'user.update', { type: 'user', id }, { ...dto });
    return this.getUser(id);
  }

  @Delete('users/:id')
  @HttpCode(204)
  @Roles('admin')
  async deleteUser(@CurrentAdmin() admin: AdminContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.calls.endAllFor(id);
    const deleted = await this.db.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    if (deleted.length === 0) throw new NotFoundException();
    this.realtime.disconnectUser(id);
    await this.audit.log(admin.adminId, 'user.delete', { type: 'user', id });
  }

  /**
   * Code de récupération perdu : un administrateur génère un nouveau code, à remettre à la personne
   * seulement après vérification de son identité. Toutes les sessions existantes sont fermées.
   */
  @Post('users/:id/recovery-code')
  @Roles('admin')
  async resetRecovery(@CurrentAdmin() admin: AdminContext, @Param('id', ParseUUIDPipe) id: string) {
    const code = this.crypto.generateRecoveryCode();
    const updated = await this.db
      .update(users)
      .set({ recoveryCodeHash: await this.crypto.hashSecret(this.crypto.normalizeRecoveryCode(code)) })
      .where(eq(users.id, id))
      .returning({ id: users.id });
    if (updated.length === 0) throw new NotFoundException();
    await this.db.delete(devices).where(eq(devices.userId, id));
    await this.audit.log(admin.adminId, 'user.recovery_code_reset', { type: 'user', id });
    return { recoveryCode: code };
  }

  @Get('reports')
  @Roles('admin', 'moderator', 'support')
  async listReports(@Query() q: ReportsQuery) {
    const page = q.page ?? 1;
    const items = await this.db
      .select({
        id: reports.id,
        reason: reports.reason,
        description: reports.description,
        status: reports.status,
        priority: reports.priority,
        createdAt: reports.createdAt,
        resolvedAt: reports.resolvedAt,
        reporterId: reports.reporterId,
        reportedId: reports.reportedId,
        reportedPseudonym: profiles.pseudonym,
      })
      .from(reports)
      .leftJoin(profiles, eq(profiles.userId, reports.reportedId))
      .where(q.status ? eq(reports.status, q.status) : undefined)
      .orderBy(desc(reports.priority), desc(reports.createdAt))
      .limit(PAGE)
      .offset((page - 1) * PAGE);
    return { items, page };
  }

  @Patch('reports/:id')
  @Roles('admin', 'moderator')
  async updateReport(
    @CurrentAdmin() admin: AdminContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateReportDto,
  ) {
    const closed = dto.status === 'resolved' || dto.status === 'dismissed';
    const [report] = await this.db
      .update(reports)
      .set({ status: dto.status, handledBy: admin.adminId, resolvedAt: closed ? new Date() : null })
      .where(eq(reports.id, id))
      .returning();
    if (!report) throw new NotFoundException();
    if (dto.releaseHold && report.reportedId) {
      const [open] = await this.db
        .select({ n: count() })
        .from(reports)
        .where(and(eq(reports.reportedId, report.reportedId), inArray(reports.status, ['open', 'in_review'])));
      if (open.n === 0) {
        await this.db.update(users).set({ moderationHold: false }).where(eq(users.id, report.reportedId));
      }
    }
    await this.audit.log(admin.adminId, 'report.update', { type: 'report', id }, { ...dto });
    return report;
  }
}
