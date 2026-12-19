import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnApplicationShutdown,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { DB, Database } from '../../database/database.module';
import { profiles } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';
import { PushService } from '../push/push.service';
import { RealtimeService } from '../realtime/realtime.gateway';
import { StatsService } from '../stats/stats.service';
import { CallKind, CallPolicyService, CallRefusal } from './call-policy.service';
import { LivekitService } from './livekit.service';

export type EndReason =
  | 'ended'
  | 'declined'
  | 'cancelled'
  | 'no_answer'
  | 'blocked'
  | 'contact_removed'
  | 'unavailable';

interface CallState {
  caller: string;
  callee: string;
  kind: CallKind;
  state: 'ringing' | 'active';
  room: string;
  startedAt?: string;
}

const MAX_CALL_SECONDS = 4 * 3600;
const callKey = (id: string) => `call:${id}`;
const busyKey = (userId: string) => `busy:${userId}`;

const REFUSALS: Record<CallRefusal, string> = {
  self: 'Action impossible.',
  not_connected: 'Vous ne pouvez appeler que vos connexions mutuelles.',
  blocked: 'Cet appel n’est pas possible.',
  unavailable: 'Cette personne n’est pas disponible.',
  video_refused: 'Cette personne accepte uniquement les appels audio.',
};

/**
 * Appels audio et vidéo en direct (section 6).
 * L'état d'un appel n'existe que dans Redis le temps de l'appel. À la fin : salle LiveKit fermée,
 * clés effacées, seuls les compteurs du jour augmentent (1 appel, n secondes), sans identifiant.
 */
@Injectable()
export class CallsService implements OnApplicationShutdown {
  private readonly logger = new Logger('Calls');
  private readonly timers = new Map<string, NodeJS.Timeout>();

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(DB) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly policy: CallPolicyService,
    private readonly livekit: LivekitService,
    private readonly realtime: RealtimeService,
    private readonly push: PushService,
    private readonly stats: StatsService,
  ) {}

  async start(callerId: string, calleeId: string, kind: CallKind) {
    const check = await this.policy.check(callerId, calleeId, kind);
    if (!check.allowed) throw new ForbiddenException(REFUSALS[check.reason]);
    const livekitUrl = await this.livekit.url(); // 503 si LiveKit n'est pas configuré

    const callId = randomUUID();
    const ringSeconds = Math.ceil(this.config.ringTimeoutMs / 1000) + 15;
    if (!(await this.redis.set(busyKey(callerId), callId, 'EX', ringSeconds, 'NX'))) {
      throw new ConflictException('Vous êtes déjà en appel.');
    }
    if (!(await this.redis.set(busyKey(calleeId), callId, 'EX', ringSeconds, 'NX'))) {
      await this.releaseBusy(callerId, callId);
      throw new ConflictException('Cette personne est déjà en appel.');
    }

    const room = `call_${callId}`;
    const call: CallState = { caller: callerId, callee: calleeId, kind, state: 'ringing', room };
    await this.redis.multi().hset(callKey(callId), call).expire(callKey(callId), ringSeconds).exec();
    await this.livekit.createRoom(room);
    const token = await this.livekit.joinToken(room, callerId, kind);

    const [caller, callee] = await Promise.all([this.publicCard(callerId), this.publicCard(calleeId)]);
    this.realtime.emit(calleeId, 'call.incoming', { callId, kind, caller });
    if (!(await this.realtime.isOnline(calleeId))) {
      await this.push.sendIncomingCall(calleeId, { callId, kind, callerId, callerPseudonym: caller.pseudonym });
    }
    this.timers.set(
      callId,
      setTimeout(() => this.finish(callId, 'no_answer').catch((e) => this.logger.error(e)), this.config.ringTimeoutMs),
    );
    return { callId, kind, room, token, livekitUrl, peer: callee };
  }

  async accept(userId: string, callId: string) {
    const call = await this.get(callId);
    if (call.callee !== userId) throw new NotFoundException('Appel introuvable.');
    if (call.state !== 'ringing') throw new ConflictException('Cet appel n’est plus en attente.');
    const check = await this.policy.check(call.caller, call.callee, call.kind);
    if (!check.allowed) {
      await this.finish(callId, 'unavailable');
      throw new ForbiddenException(REFUSALS[check.reason]);
    }
    this.clearTimer(callId);
    await this.redis
      .multi()
      .hset(callKey(callId), { state: 'active', startedAt: new Date().toISOString() })
      .expire(callKey(callId), MAX_CALL_SECONDS)
      .expire(busyKey(call.caller), MAX_CALL_SECONDS)
      .expire(busyKey(call.callee), MAX_CALL_SECONDS)
      .exec();
    const token = await this.livekit.joinToken(call.room, userId, call.kind);
    this.realtime.emit(call.caller, 'call.accepted', { callId });
    // Les autres appareils de la personne appelée arrêtent de sonner.
    this.realtime.emit(call.callee, 'call.accepted', { callId, answeredHere: false });
    await this.push.sendCallCancelled(call.callee, callId);
    return { callId, kind: call.kind, room: call.room, token, livekitUrl: await this.livekit.url(), peer: await this.publicCard(call.caller) };
  }

  async decline(userId: string, callId: string): Promise<void> {
    const call = await this.get(callId);
    if (call.callee !== userId) throw new NotFoundException('Appel introuvable.');
    await this.finish(callId, 'declined');
  }

  async end(userId: string, callId: string): Promise<void> {
    const call = await this.get(callId);
    if (call.caller !== userId && call.callee !== userId) throw new NotFoundException('Appel introuvable.');
    const reason: EndReason = call.state === 'active' ? 'ended' : userId === call.caller ? 'cancelled' : 'declined';
    await this.finish(callId, reason);
  }

  /** Passage de la vidéo à l'audio (jamais l'inverse en cours d'appel). */
  async switchToAudio(userId: string, callId: string): Promise<void> {
    const call = await this.get(callId);
    if (call.caller !== userId && call.callee !== userId) throw new NotFoundException('Appel introuvable.');
    if (call.state !== 'active' || call.kind !== 'video') throw new ConflictException('Action impossible.');
    await this.redis.hset(callKey(callId), { kind: 'audio' });
    const other = call.caller === userId ? call.callee : call.caller;
    this.realtime.emit(other, 'call.switch_audio', { callId });
  }

  /** Blocage ou contact retiré pendant un appel : l'appel est coupé. */
  async endBetween(a: string, b: string, reason: EndReason): Promise<void> {
    const callId = await this.redis.get(busyKey(a));
    if (!callId) return;
    const raw = await this.redis.hgetall(callKey(callId));
    if ((raw.caller === a && raw.callee === b) || (raw.caller === b && raw.callee === a)) await this.finish(callId, reason);
  }

  /** Compte suspendu ou supprimé : tout appel en cours est coupé. */
  async endAllFor(userId: string): Promise<void> {
    const callId = await this.redis.get(busyKey(userId));
    if (callId) await this.finish(callId, 'unavailable');
  }

  async finish(callId: string, reason: EndReason): Promise<void> {
    this.clearTimer(callId);
    const raw = (await this.redis.hgetall(callKey(callId))) as unknown as Partial<CallState>;
    // Un seul « finisseur » : celui qui efface la clé.
    if (!raw.caller || (await this.redis.del(callKey(callId))) === 0) return;
    const call = raw as CallState;
    await Promise.all([this.releaseBusy(call.caller, callId), this.releaseBusy(call.callee, callId)]);
    await this.livekit.deleteRoom(call.room);
    if (call.state === 'active' && call.startedAt) {
      const seconds = Math.max(0, Math.round((Date.now() - Date.parse(call.startedAt)) / 1000));
      await this.stats.increment('calls');
      await this.stats.increment('callSeconds', seconds);
    } else {
      await this.push.sendCallCancelled(call.callee, callId);
    }
    for (const userId of [call.caller, call.callee]) this.realtime.emit(userId, 'call.ended', { callId, reason });
  }

  onApplicationShutdown(): void {
    for (const t of this.timers.values()) clearTimeout(t);
    this.timers.clear();
  }

  private async get(callId: string): Promise<CallState> {
    const raw = await this.redis.hgetall(callKey(callId));
    if (!raw.caller) throw new NotFoundException('Appel introuvable ou terminé.');
    return raw as unknown as CallState;
  }

  private async releaseBusy(userId: string, callId: string): Promise<void> {
    // N'efface la clé que si elle concerne bien cet appel.
    await this.redis.eval(
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end",
      1,
      busyKey(userId),
      callId,
    );
  }

  private clearTimer(callId: string): void {
    const t = this.timers.get(callId);
    if (t) clearTimeout(t);
    this.timers.delete(callId);
  }

  private async publicCard(userId: string) {
    const [p] = await this.db
      .select({ pseudonym: profiles.pseudonym, avatarPreset: profiles.avatarPreset })
      .from(profiles)
      .where(eq(profiles.userId, userId));
    return { id: userId, pseudonym: p?.pseudonym ?? '', avatarPreset: p?.avatarPreset ?? 'a1' };
  }
}
