import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { AccessToken, RoomServiceClient, TrackSource } from 'livekit-server-sdk';
import { IntegrationsService, LivekitConfig } from '../../common/integrations.service';
import { CallKind } from './call-policy.service';

/**
 * Accès au serveur média LiveKit.
 * Chaque appel = une salle privée de 2 personnes maximum, détruite à la fin.
 * Les jetons interdisent : le canal de données (donc toute messagerie), le partage d'écran,
 * et la vidéo pour un appel audio. Aucun enregistrement (egress) n'est jamais lancé.
 */
@Injectable()
export class LivekitService {
  private readonly logger = new Logger('LiveKit');
  private client?: { signature: string; rooms: RoomServiceClient };

  constructor(private readonly integrations: IntegrationsService) {}

  /** Adresse du serveur média ; 503 si les clés LiveKit ne sont pas encore saisies. */
  async url(): Promise<string> {
    return (await this.assertConfigured()).url;
  }

  /** Jeton valable 2 minutes pour rejoindre la salle (la connexion reste ouverte ensuite). */
  async joinToken(room: string, userId: string, kind: CallKind): Promise<string> {
    const lk = await this.assertConfigured();
    const token = new AccessToken(lk.apiKey, lk.apiSecret, { identity: userId, ttl: 120 });
    token.addGrant({
      room,
      roomJoin: true,
      roomCreate: false,
      roomList: false,
      roomRecord: false,
      roomAdmin: false,
      canPublish: true,
      canSubscribe: true,
      canPublishData: false,
      canUpdateOwnMetadata: false,
      canPublishSources: kind === 'video' ? [TrackSource.MICROPHONE, TrackSource.CAMERA] : [TrackSource.MICROPHONE],
    });
    return token.toJwt();
  }

  /** Crée la salle (2 personnes, fermée 30 s après le départ du dernier). Au mieux : LiveKit la crée sinon à l'arrivée. */
  async createRoom(room: string): Promise<void> {
    await this.bestEffort((rooms) => rooms.createRoom({ name: room, maxParticipants: 2, emptyTimeout: 30, departureTimeout: 10 }));
  }

  /** Ferme la salle : les deux participants sont déconnectés et les flux arrêtés. */
  async deleteRoom(room: string): Promise<void> {
    await this.bestEffort((rooms) => rooms.deleteRoom(room));
  }

  private async assertConfigured(): Promise<LivekitConfig> {
    const lk = await this.integrations.livekit();
    if (!lk) throw new ServiceUnavailableException('Les appels ne sont pas encore configurés sur ce serveur.');
    return lk;
  }

  /** Client de l'API LiveKit, recréé si les clés ont changé dans le panneau. */
  private async rooms(): Promise<RoomServiceClient | undefined> {
    const lk = await this.integrations.livekit();
    if (!lk) return undefined;
    const signature = `${lk.url}|${lk.apiKey}|${lk.apiSecret}`;
    if (this.client?.signature !== signature) {
      this.client = { signature, rooms: new RoomServiceClient(lk.url.replace(/^ws/, 'http'), lk.apiKey, lk.apiSecret) };
    }
    return this.client.rooms;
  }

  private async bestEffort(fn: (rooms: RoomServiceClient) => Promise<unknown>): Promise<void> {
    const rooms = await this.rooms();
    if (!rooms) return;
    try {
      await Promise.race([fn(rooms), new Promise((_, reject) => setTimeout(() => reject(new Error('délai dépassé')), 5000))]);
    } catch (e) {
      this.logger.warn(`API LiveKit : ${(e as Error).message}`);
    }
  }
}
