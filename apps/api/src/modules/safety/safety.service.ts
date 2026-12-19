import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { and, asc, countDistinct, eq, gt, inArray, or, sql } from 'drizzle-orm';
import Redis from 'ioredis';
import { DB, Database } from '../../database/database.module';
import { blocks, connections, likes, notifications, profiles, reportReason, reports, users } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';
import { SEEN_TTL_SECONDS } from '../discovery/discovery.service';
import { CallsService } from '../calls/calls.service';
import { RealtimeService } from '../realtime/realtime.gateway';

export class BlockDto {
  @IsUUID() userId: string;
}

export class ReportDto {
  @IsUUID() userId: string;
  @IsIn(reportReason.enumValues) reason: (typeof reportReason.enumValues)[number];
  /** Les appels n'étant jamais enregistrés, la description écrite est le seul élément du signalement. */
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsBoolean() alsoBlock?: boolean;
}

/** Nombre de personnes différentes qui, en 30 jours, retirent un profil de la découverte en attendant un modérateur. */
export const REPORTS_BEFORE_HOLD = 3;

/**
 * Blocage et signalement (gratuits pour tous, section 16).
 *  - Bloquer supprime la connexion et les cœurs, rend les deux profils invisibles l'un pour l'autre
 *    et interdit tout appel dans les deux sens.
 *  - Signaler ne prévient jamais la personne signalée. « Semble mineur » est traité en priorité et retire
 *    immédiatement le profil de la découverte, comme le font 3 signalements de personnes différentes.
 */
@Injectable()
export class SafetyService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly calls: CallsService,
    private readonly realtime: RealtimeService,
  ) {}

  async block(blockerId: string, blockedId: string): Promise<void> {
    if (blockerId === blockedId) throw new BadRequestException('Action impossible.');
    await this.assertUserExists(blockedId);
    const [a, b] = blockerId < blockedId ? [blockerId, blockedId] : [blockedId, blockerId];
    await this.db.transaction(async (tx) => {
      await tx.insert(blocks).values({ blockerId, blockedId }).onConflictDoNothing();
      await tx.delete(connections).where(and(eq(connections.userA, a), eq(connections.userB, b)));
      await tx
        .delete(likes)
        .where(
          or(
            and(eq(likes.fromUser, blockerId), eq(likes.toUser, blockedId)),
            and(eq(likes.fromUser, blockedId), eq(likes.toUser, blockerId)),
          ),
        );
      // Les notifications qui mentionnent l'autre personne disparaissent aussi, des deux côtés.
      await tx
        .delete(notifications)
        .where(
          or(
            and(eq(notifications.userId, blockerId), sql`${notifications.payload}->>'peerId' = ${blockedId}`),
            and(eq(notifications.userId, blockedId), sql`${notifications.payload}->>'peerId' = ${blockerId}`),
          ),
        );
    });
    // Un appel en cours entre les deux est coupé immédiatement ; le contact disparaît de l'écran de l'autre.
    await this.calls.endBetween(blockerId, blockedId, 'blocked');
    this.realtime.emit(blockedId, 'contact.removed', { userId: blockerId });
  }

  /** Débloquer ne recrée pas la connexion : il faudra deux nouveaux cœurs. */
  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.db.delete(blocks).where(and(eq(blocks.blockerId, blockerId), eq(blocks.blockedId, blockedId)));
    await this.redis
      .multi()
      .sadd(`seen:${blockerId}`, blockedId)
      .expire(`seen:${blockerId}`, SEEN_TTL_SECONDS)
      .exec();
  }

  list(blockerId: string) {
    return this.db
      .select({ id: blocks.blockedId, pseudonym: profiles.pseudonym, avatarPreset: profiles.avatarPreset })
      .from(blocks)
      .innerJoin(profiles, eq(profiles.userId, blocks.blockedId))
      .where(eq(blocks.blockerId, blockerId))
      .orderBy(asc(profiles.pseudonymLower));
  }

  async report(reporterId: string, dto: ReportDto): Promise<{ received: true }> {
    if (reporterId === dto.userId) throw new BadRequestException('Action impossible.');
    await this.assertUserExists(dto.userId);
    const priority = dto.reason === 'seems_minor';

    await this.db
      .insert(reports)
      .values({
        reporterId,
        reportedId: dto.userId,
        reason: dto.reason,
        description: dto.description?.trim() || null,
        priority,
      })
      .onConflictDoNothing(); // un seul signalement ouvert par personne et par profil

    const [{ n }] = await this.db
      .select({ n: countDistinct(reports.reporterId) })
      .from(reports)
      .where(
        and(
          eq(reports.reportedId, dto.userId),
          inArray(reports.status, ['open', 'in_review']),
          gt(reports.createdAt, sql`now() - interval '30 days'`),
        ),
      );
    if (priority || n >= REPORTS_BEFORE_HOLD) {
      await this.db.update(users).set({ moderationHold: true }).where(eq(users.id, dto.userId));
    }
    if (dto.alsoBlock) await this.block(reporterId, dto.userId);
    return { received: true };
  }

  private async assertUserExists(userId: string): Promise<void> {
    const [u] = await this.db.select({ id: users.id }).from(users).where(eq(users.id, userId));
    if (!u) throw new NotFoundException('Utilisateur introuvable.');
  }
}

@Controller()
@UseGuards(AuthGuard)
export class SafetyController {
  constructor(private readonly safety: SafetyService) {}

  @Get('blocks')
  list(@CurrentAuth() auth: AuthContext) {
    return this.safety.list(auth.userId);
  }

  @Post('blocks')
  @HttpCode(204)
  async block(@CurrentAuth() auth: AuthContext, @Body() dto: BlockDto) {
    await this.safety.block(auth.userId, dto.userId);
  }

  @Delete('blocks/:id')
  @HttpCode(204)
  async unblock(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.safety.unblock(auth.userId, id);
  }

  /** 20 signalements par jour et par adresse IP : assez pour un usage normal, pas pour du harcèlement par signalements. */
  @Post('reports')
  @HttpCode(201)
  @Throttle({ default: { limit: 20, ttl: 86_400_000 } })
  report(@CurrentAuth() auth: AuthContext, @Body() dto: ReportDto) {
    return this.safety.report(auth.userId, dto);
  }
}
