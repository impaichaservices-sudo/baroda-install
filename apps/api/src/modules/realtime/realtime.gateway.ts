import { Inject, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  OnGatewayConnection,
  OnGatewayDisconnect,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { and, eq } from 'drizzle-orm';
import Redis from 'ioredis';
import { Server, Socket } from 'socket.io';
import { DB, Database } from '../../database/database.module';
import { devices, users } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';

const PRESENCE_TTL = 90; // secondes ; l'app renouvelle toutes les 60 s
const room = (userId: string) => `user:${userId}`;

/**
 * Temps réel (WebSocket) : sonnerie et réponses d'appel, connexion mutuelle, contact retiré.
 * Aucun canal ne transporte de texte entre utilisateurs : seuls des événements émis par le serveur circulent.
 * Le seul message accepté du téléphone est « presence.ping ».
 */
@WebSocketGateway({ path: '/v1/realtime', transports: ['websocket'], cors: false })
export class RealtimeGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private readonly logger = new Logger('Realtime');

  constructor(
    private readonly jwt: JwtService,
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async handleConnection(client: Socket): Promise<void> {
    try {
      const token = String(client.handshake.auth?.token ?? '');
      const payload = await this.jwt.verifyAsync<{ sub: string; did: string; typ: string }>(token);
      if (payload.typ !== 'access') throw new Error('type');
      const [row] = await this.db
        .select({ status: users.status })
        .from(users)
        .innerJoin(devices, and(eq(devices.userId, users.id), eq(devices.id, payload.did)))
        .where(eq(users.id, payload.sub));
      if (!row || row.status !== 'active') throw new Error('compte');
      client.data.userId = payload.sub;
      await client.join(room(payload.sub));
      await this.redis.set(`presence:${payload.sub}`, '1', 'EX', PRESENCE_TTL);
    } catch {
      client.emit('session.expired');
      client.disconnect(true);
    }
  }

  async handleDisconnect(client: Socket): Promise<void> {
    const userId: string | undefined = client.data.userId;
    if (!userId) return;
    const remaining = await this.server.in(room(userId)).fetchSockets().catch(() => []);
    if (remaining.length === 0) await this.redis.del(`presence:${userId}`);
  }

  @SubscribeMessage('presence.ping')
  async ping(client: Socket): Promise<void> {
    if (client.data.userId) await this.redis.set(`presence:${client.data.userId}`, '1', 'EX', PRESENCE_TTL);
  }
}

/** Envoi d'événements aux téléphones d'un utilisateur (tous ses appareils connectés). */
@Injectable()
export class RealtimeService {
  constructor(
    private readonly gateway: RealtimeGateway,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  emit(userId: string, event: RealtimeEvent, data: Record<string, unknown>): void {
    this.gateway.server?.to(room(userId)).emit(event, data);
  }

  async isOnline(userId: string): Promise<boolean> {
    return (await this.redis.exists(`presence:${userId}`)) === 1;
  }

  async onlineAmong(userIds: string[]): Promise<Set<string>> {
    if (userIds.length === 0) return new Set();
    const flags = await this.redis.mget(userIds.map((id) => `presence:${id}`));
    return new Set(userIds.filter((_, i) => flags[i] !== null));
  }

  /** Déconnecte immédiatement les WebSockets d'un compte (suspension, suppression). */
  disconnectUser(userId: string): void {
    this.gateway.server?.in(room(userId)).disconnectSockets(true);
  }
}

export type RealtimeEvent =
  | 'match.created'
  | 'contact.removed'
  | 'call.incoming'
  | 'call.accepted'
  | 'call.declined'
  | 'call.ended'
  | 'call.switch_audio';
