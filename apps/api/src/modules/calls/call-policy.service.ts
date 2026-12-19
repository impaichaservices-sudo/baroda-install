import { Inject, Injectable } from '@nestjs/common';
import { and, eq, or } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';
import { blocks, connections, profiles, users } from '../../database/schema';

export type CallKind = 'audio' | 'video';
export type CallRefusal = 'self' | 'not_connected' | 'blocked' | 'unavailable' | 'video_refused';

/**
 * Règle unique « qui peut appeler qui », utilisée par le module d'appels (phase 5).
 * Un appel n'est possible qu'entre deux contacts mutuels, actifs, sans blocage dans aucun sens,
 * et en vidéo seulement si la personne appelée accepte la vidéo.
 */
@Injectable()
export class CallPolicyService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async check(callerId: string, calleeId: string, kind: CallKind): Promise<{ allowed: true } | { allowed: false; reason: CallRefusal }> {
    if (callerId === calleeId) return { allowed: false, reason: 'self' };

    const [blocked] = await this.db
      .select({ x: blocks.blockerId })
      .from(blocks)
      .where(
        or(
          and(eq(blocks.blockerId, callerId), eq(blocks.blockedId, calleeId)),
          and(eq(blocks.blockerId, calleeId), eq(blocks.blockedId, callerId)),
        ),
      );
    if (blocked) return { allowed: false, reason: 'blocked' };

    const [a, b] = callerId < calleeId ? [callerId, calleeId] : [calleeId, callerId];
    const [connected] = await this.db
      .select({ id: connections.id })
      .from(connections)
      .where(and(eq(connections.userA, a), eq(connections.userB, b)));
    if (!connected) return { allowed: false, reason: 'not_connected' };

    const people = await this.db
      .select({ id: users.id, status: users.status, acceptVideo: profiles.acceptVideo })
      .from(users)
      .innerJoin(profiles, eq(profiles.userId, users.id))
      .where(or(eq(users.id, callerId), eq(users.id, calleeId)));
    if (people.length !== 2 || people.some((p) => p.status !== 'active')) return { allowed: false, reason: 'unavailable' };
    if (kind === 'video' && !people.find((p) => p.id === calleeId)?.acceptVideo) {
      return { allowed: false, reason: 'video_refused' };
    }
    return { allowed: true };
  }
}
