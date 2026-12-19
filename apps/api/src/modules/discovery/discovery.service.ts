import { BadRequestException, ForbiddenException, Inject, Injectable } from '@nestjs/common';
import { and, eq, isNotNull, or, sql } from 'drizzle-orm';
import Redis from 'ioredis';
import { DB, Database } from '../../database/database.module';
import { connections, likes, profiles } from '../../database/schema';
import { SettingsService } from '../../common/settings.service';
import { REDIS } from '../../redis/redis.module';
import { NotificationsService } from '../notifications/notifications.service';
import { PublicProfile } from '../profiles/profile.view';
import { ProfilesService } from '../profiles/profiles.service';
import { StatsService } from '../stats/stats.service';
import { PushService } from '../push/push.service';
import { RealtimeService } from '../realtime/realtime.gateway';

/** Mémoire courte anti-répétition (profils passés ou aimés) : 3 jours dans Redis, jamais affichée ni conservée. */
export const SEEN_TTL_SECONDS = 3 * 24 * 3600;
const seenKey = (userId: string) => `seen:${userId}`;

export interface DiscoverFilters {
  typeId?: number;
  interestId?: number;
  language?: string;
  availableOnly?: boolean;
  limit?: number;
}

export interface LikeResult {
  mutual: boolean;
  contact?: PublicProfile;
}

/**
 * Découverte et cœur mutuel.
 * Règles (section 4 du cahier des charges) :
 *  - un cœur seul ne crée rien et reste invisible pour l'autre ;
 *  - deux cœurs réciproques créent une connexion mutuelle et notifient les deux personnes ;
 *  - les profils passés ne sont pas conservés comme historique.
 */
@Injectable()
export class DiscoveryService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly profiles: ProfilesService,
    private readonly notifications: NotificationsService,
    private readonly stats: StatsService,
    private readonly settings: SettingsService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
  ) {}

  /**
   * Classement : centres d'intérêt communs (x3) + types de connexion communs (x2) + langues communes (x1)
   * + même zone si les deux l'autorisent (x1), puis un ordre aléatoire à égalité.
   */
  async discover(viewerId: string, filters: DiscoverFilters): Promise<PublicProfile[]> {
    await this.assertComplete(viewerId);
    const seen = await this.redis.smembers(seenKey(viewerId));
    // Tableau PostgreSQL passé en un seul paramètre (les identifiants viennent de Redis et sont des UUID).
    const seenLiteral = `{${seen.filter((id) => /^[0-9a-f-]{36}$/i.test(id)).join(',')}}`;
    const limit = Math.min(Math.max(filters.limit ?? 10, 1), 20);

    const rows = await this.db.execute<{ user_id: string }>(sql`
      WITH me AS (
        SELECT languages, region_label, use_location FROM profiles WHERE user_id = ${viewerId}
      ),
      my_interests AS (SELECT interest_id FROM user_interests WHERE user_id = ${viewerId}),
      my_types AS (SELECT type_id FROM user_connection_types WHERE user_id = ${viewerId})
      SELECT p.user_id,
        (
          3 * (SELECT count(*) FROM user_interests ui WHERE ui.user_id = p.user_id AND ui.interest_id IN (SELECT interest_id FROM my_interests))
          + 2 * (SELECT count(*) FROM user_connection_types ut WHERE ut.user_id = p.user_id AND ut.type_id IN (SELECT type_id FROM my_types))
          + cardinality(ARRAY(SELECT unnest(p.languages) INTERSECT SELECT unnest(me.languages)))
          + CASE WHEN p.use_location AND me.use_location AND p.region_label IS NOT NULL
                  AND lower(p.region_label) = lower(me.region_label) THEN 1 ELSE 0 END
        ) AS score
      FROM profiles p
      JOIN users u ON u.id = p.user_id
      CROSS JOIN me
      WHERE p.user_id <> ${viewerId}
        AND u.status = 'active'
        AND NOT u.moderation_hold
        AND p.completed_at IS NOT NULL
        AND p.discoverable
        AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE (b.blocker_id = ${viewerId} AND b.blocked_id = p.user_id)
             OR (b.blocker_id = p.user_id AND b.blocked_id = ${viewerId}))
        AND NOT EXISTS (
          SELECT 1 FROM connections c
          WHERE (c.user_a = ${viewerId} AND c.user_b = p.user_id)
             OR (c.user_b = ${viewerId} AND c.user_a = p.user_id))
        AND NOT EXISTS (
          SELECT 1 FROM likes l WHERE l.from_user = ${viewerId} AND l.to_user = p.user_id AND l.expires_at > now())
        AND NOT (p.user_id = ANY(${seenLiteral}::uuid[]))
        ${filters.typeId ? sql`AND EXISTS (SELECT 1 FROM user_connection_types t WHERE t.user_id = p.user_id AND t.type_id = ${filters.typeId})` : sql``}
        ${filters.interestId ? sql`AND EXISTS (SELECT 1 FROM user_interests i WHERE i.user_id = p.user_id AND i.interest_id = ${filters.interestId})` : sql``}
        ${filters.language ? sql`AND ${filters.language} = ANY(p.languages)` : sql``}
        ${filters.availableOnly ? sql`AND p.show_availability AND p.availability_note IS NOT NULL` : sql``}
      ORDER BY score DESC, random()
      LIMIT ${limit}
    `);

    const result: PublicProfile[] = [];
    for (const row of rows.rows) {
      result.push(await this.profiles.getPublicProfile(viewerId, row.user_id));
    }
    return result;
  }

  /** Passer : le profil n'est plus proposé pendant quelques jours. Rien n'est écrit en base. */
  async pass(viewerId: string, targetId: string): Promise<void> {
    if (viewerId === targetId) throw new BadRequestException();
    await this.markSeen(viewerId, targetId);
  }

  async like(viewerId: string, targetId: string): Promise<LikeResult> {
    if (viewerId === targetId) throw new BadRequestException('Action impossible.');
    await this.assertComplete(viewerId);
    // 404 si le profil n'est pas visible (bloqué, suspendu, incomplet, masqué).
    const target = await this.profiles.getPublicProfile(viewerId, targetId);
    await this.markSeen(viewerId, targetId);

    const { likeExpiryDays } = await this.settings.retention();
    const likeExpiresAt = new Date(Date.now() + likeExpiryDays * 86_400_000);
    const [userA, userB] = viewerId < targetId ? [viewerId, targetId] : [targetId, viewerId];
    const outcome = await this.db.transaction(async (tx) => {
      // Verrou sur la paire : deux cœurs simultanés ne peuvent pas se manquer.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${userA + userB}))`);

      const [existing] = await tx
        .select({ id: connections.id })
        .from(connections)
        .where(and(eq(connections.userA, userA), eq(connections.userB, userB)));
      if (existing) return 'already' as const;

      const [reverse] = await tx
        .select({ expiresAt: likes.expiresAt })
        .from(likes)
        .where(and(eq(likes.fromUser, targetId), eq(likes.toUser, viewerId), sql`${likes.expiresAt} > now()`));

      if (!reverse) {
        await tx
          .insert(likes)
          .values({
            fromUser: viewerId,
            toUser: targetId,
            expiresAt: likeExpiresAt,
          })
          .onConflictDoUpdate({
            target: [likes.fromUser, likes.toUser],
            set: { expiresAt: likeExpiresAt },
          });
        return 'pending' as const;
      }

      // Cœur mutuel : les deux cœurs sont effacés, la connexion est créée.
      await tx
        .delete(likes)
        .where(
          or(
            and(eq(likes.fromUser, viewerId), eq(likes.toUser, targetId)),
            and(eq(likes.fromUser, targetId), eq(likes.toUser, viewerId)),
          ),
        );
      await tx.insert(connections).values({ userA, userB });
      const pseudos = await tx
        .select({ userId: profiles.userId, pseudonym: profiles.pseudonym })
        .from(profiles)
        .where(and(or(eq(profiles.userId, viewerId), eq(profiles.userId, targetId)), isNotNull(profiles.pseudonym)));
      const pseudoOf = (id: string) => pseudos.find((p) => p.userId === id)?.pseudonym ?? '';
      await this.notifications.create(viewerId, 'mutual_connection', { peerId: targetId, pseudonym: pseudoOf(targetId) }, tx);
      await this.notifications.create(targetId, 'mutual_connection', { peerId: viewerId, pseudonym: pseudoOf(viewerId) }, tx);
      return 'mutual' as const;
    });

    if (outcome === 'pending') return { mutual: false };
    if (outcome === 'mutual') {
      await this.stats.increment('mutualConnections');
      // L'autre personne est prévenue en direct (écran « Connexion mutuelle ! ») ou par une notification neutre.
      const viewerSeenByTarget = await this.profiles.getPublicProfile(targetId, viewerId).catch(() => null);
      this.realtime.emit(targetId, 'match.created', { contact: viewerSeenByTarget });
      if (!(await this.realtime.isOnline(targetId))) await this.push.sendNewConnection(targetId);
    }
    return { mutual: true, contact: target };
  }

  private async markSeen(viewerId: string, targetId: string): Promise<void> {
    await this.redis.multi().sadd(seenKey(viewerId), targetId).expire(seenKey(viewerId), SEEN_TTL_SECONDS).exec();
  }

  private async assertComplete(userId: string): Promise<void> {
    const [p] = await this.db.select({ completedAt: profiles.completedAt }).from(profiles).where(eq(profiles.userId, userId));
    if (!p?.completedAt) throw new ForbiddenException('Complétez votre profil pour découvrir d’autres personnes.');
  }
}
