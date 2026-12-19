import { Controller, Delete, Get, HttpCode, Inject, Injectable, NotFoundException, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { and, eq, or, sql } from 'drizzle-orm';
import Redis from 'ioredis';
import { DB, Database } from '../../database/database.module';
import { connections, interests, likes, notifications, profiles, userInterests } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';
import { SEEN_TTL_SECONDS } from '../discovery/discovery.service';
import { CallsService } from '../calls/calls.service';
import { RealtimeService } from '../realtime/realtime.gateway';

export interface Contact {
  id: string;
  pseudonym: string;
  avatarPreset: string;
  commonInterests: string[];
  availabilityNote: string | null;
  acceptVideo: boolean;
  /** En ligne maintenant, seulement si la personne a autorisé l'affichage de sa disponibilité. */
  online: boolean;
}

/**
 * « Mes contacts » : uniquement les connexions mutuelles. Ce n'est pas un historique d'échanges :
 * aucune date d'appel, aucun message, aucune durée n'y figure.
 */
@Injectable()
export class ContactsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly realtime: RealtimeService,
    private readonly calls: CallsService,
  ) {}

  async list(userId: string): Promise<Contact[]> {
    const rows = await this.db
      .select({ userA: connections.userA, userB: connections.userB })
      .from(connections)
      .where(or(eq(connections.userA, userId), eq(connections.userB, userId)));
    const peerIds = rows.map((r) => (r.userA === userId ? r.userB : r.userA));
    if (peerIds.length === 0) return [];

    const mine = new Set(
      (await this.db.select({ id: userInterests.interestId }).from(userInterests).where(eq(userInterests.userId, userId))).map(
        (r) => r.id,
      ),
    );
    const online = await this.realtime.onlineAmong(peerIds);
    const contacts: Contact[] = [];
    for (const peerId of peerIds) {
      const [p] = await this.db.select().from(profiles).where(eq(profiles.userId, peerId));
      if (!p) continue;
      const theirs = await this.db
        .select({ id: interests.id, name: interests.name })
        .from(userInterests)
        .innerJoin(interests, eq(interests.id, userInterests.interestId))
        .where(eq(userInterests.userId, peerId));
      contacts.push({
        id: peerId,
        pseudonym: p.pseudonym ?? '',
        avatarPreset: p.avatarPreset,
        commonInterests: theirs.filter((i) => mine.has(i.id)).map((i) => i.name),
        availabilityNote: p.showAvailability ? p.availabilityNote : null,
        acceptVideo: p.acceptVideo,
        online: p.showAvailability && online.has(peerId),
      });
    }
    return contacts.sort((a, b) => a.pseudonym.localeCompare(b.pseudonym, 'fr'));
  }

  /**
   * Supprime la connexion pour les deux personnes. Les cœurs éventuels sont effacés et chacun
   * disparaît de la découverte de l'autre pendant quelques jours, pour éviter une reconnexion immédiate.
   */
  async remove(userId: string, peerId: string): Promise<void> {
    const [userA, userB] = userId < peerId ? [userId, peerId] : [peerId, userId];
    const deleted = await this.db
      .delete(connections)
      .where(and(eq(connections.userA, userA), eq(connections.userB, userB)))
      .returning({ id: connections.id });
    if (deleted.length === 0) throw new NotFoundException('Contact introuvable.');
    await this.calls.endBetween(userId, peerId, 'contact_removed');
    this.realtime.emit(peerId, 'contact.removed', { userId });
    await this.db
      .delete(likes)
      .where(
        or(and(eq(likes.fromUser, userId), eq(likes.toUser, peerId)), and(eq(likes.fromUser, peerId), eq(likes.toUser, userId))),
      );
    await this.db
      .delete(notifications)
      .where(
        or(
          and(eq(notifications.userId, userId), sql`${notifications.payload}->>'peerId' = ${peerId}`),
          and(eq(notifications.userId, peerId), sql`${notifications.payload}->>'peerId' = ${userId}`),
        ),
      );
    await this.redis
      .multi()
      .sadd(`seen:${userId}`, peerId)
      .expire(`seen:${userId}`, SEEN_TTL_SECONDS)
      .sadd(`seen:${peerId}`, userId)
      .expire(`seen:${peerId}`, SEEN_TTL_SECONDS)
      .exec();
  }

  async areConnected(a: string, b: string): Promise<boolean> {
    const [userA, userB] = a < b ? [a, b] : [b, a];
    const [row] = await this.db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.userA, userA), eq(connections.userB, userB)));
    return Boolean(row);
  }
}

@Controller('contacts')
@UseGuards(AuthGuard)
export class ContactsController {
  constructor(private readonly contacts: ContactsService) {}

  @Get()
  list(@CurrentAuth() auth: AuthContext) {
    return this.contacts.list(auth.userId);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.contacts.remove(auth.userId, id);
  }
}
