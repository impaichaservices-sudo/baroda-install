import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { GoogleAuth } from 'google-auth-library';
import { connect, constants } from 'node:http2';
import { createPrivateKey, sign } from 'node:crypto';
import { IntegrationsService } from '../../common/integrations.service';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { DB, Database } from '../../database/database.module';
import { devices } from '../../database/schema';

export interface IncomingCallPush {
  callId: string;
  kind: 'audio' | 'video';
  callerId: string;
  callerPseudonym: string;
}

/**
 * Notifications push.
 *  - Android : Firebase Cloud Messaging, message « data » prioritaire (l'app affiche l'écran d'appel).
 *  - iPhone : PushKit (APNs VoIP) pour la sonnerie CallKit ; FCM pour le reste.
 * Les textes restent neutres : aucune information privée sur l'écran verrouillé.
 * Sans configuration (clés absentes), les envois sont ignorés et l'application fonctionne avec le WebSocket seul.
 */
@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  private google?: { signature: string; auth: GoogleAuth };
  private apnsJwt?: { token: string; at: number };

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(DB) private readonly db: Database,
    private readonly integrations: IntegrationsService,
  ) {
    if (!config.apns) this.logger.warn('APNs non configuré : sonnerie iPhone app fermée désactivée.');
  }

  async sendIncomingCall(userId: string, call: IncomingCallPush): Promise<void> {
    const targets = await this.db.select().from(devices).where(eq(devices.userId, userId));
    await Promise.all(
      targets.map(async (d) => {
        if (d.platform === 'ios' && d.voipToken) {
          await this.sendApnsVoip(d.id, d.voipToken, { type: 'call', ...call });
        } else if (d.pushToken) {
          await this.sendFcm(d.id, d.pushToken, {
            data: { type: 'call', callId: call.callId, kind: call.kind, callerId: call.callerId, callerPseudonym: call.callerPseudonym },
            android: { priority: 'HIGH', ttl: '45s' },
          });
        }
      }),
    );
  }

  /** Nouvelle connexion mutuelle : texte neutre, sans pseudonyme. */
  async sendNewConnection(userId: string): Promise<void> {
    const targets = await this.db.select().from(devices).where(eq(devices.userId, userId));
    await Promise.all(
      targets
        .filter((d) => d.pushToken)
        .map((d) =>
          this.sendFcm(d.id, d.pushToken!, {
            notification: { title: 'BARODA', body: 'Vous avez une nouvelle connexion mutuelle.' },
            data: { type: 'mutual_connection' },
            apns: { payload: { aps: { sound: 'default' } } },
          }),
        ),
    );
  }

  /** Arrête la sonnerie sur les autres appareils (appel décroché ailleurs, annulé ou sans réponse). */
  async sendCallCancelled(userId: string, callId: string): Promise<void> {
    const targets = await this.db.select().from(devices).where(eq(devices.userId, userId));
    await Promise.all(
      targets
        .filter((d) => d.pushToken)
        .map((d) => this.sendFcm(d.id, d.pushToken!, { data: { type: 'call_cancelled', callId }, android: { priority: 'HIGH' } })),
    );
  }

  private async sendFcm(deviceId: string, token: string, message: Record<string, unknown>): Promise<void> {
    const fcm = await this.integrations.fcm();
    if (!fcm) return;
    try {
      const signature = JSON.stringify(fcm.serviceAccount);
      if (this.google?.signature !== signature) {
        this.google = {
          signature,
          auth: new GoogleAuth({ credentials: fcm.serviceAccount, scopes: ['https://www.googleapis.com/auth/firebase.messaging'] }),
        };
      }
      const accessToken = await this.google.auth.getAccessToken();
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${fcm.projectId}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token, ...message } }),
        signal: AbortSignal.timeout(8000),
      });
      if (res.status === 404 || res.status === 400) {
        const body = await res.text();
        if (/UNREGISTERED|INVALID_ARGUMENT/.test(body)) await this.forgetToken(deviceId, 'push');
      } else if (!res.ok) {
        this.logger.warn(`FCM ${res.status}`);
      }
    } catch (e) {
      this.logger.warn(`FCM indisponible : ${(e as Error).message}`);
    }
  }

  private async sendApnsVoip(deviceId: string, token: string, payload: Record<string, unknown>): Promise<void> {
    const apns = this.config.apns;
    if (!apns) return;
    const host = apns.production ? 'https://api.push.apple.com' : 'https://api.sandbox.push.apple.com';
    await new Promise<void>((resolve) => {
      const client = connect(host);
      client.on('error', (e) => {
        this.logger.warn(`APNs indisponible : ${e.message}`);
        resolve();
      });
      const req = client.request({
        [constants.HTTP2_HEADER_METHOD]: 'POST',
        [constants.HTTP2_HEADER_PATH]: `/3/device/${token}`,
        authorization: `bearer ${this.apnsToken()}`,
        'apns-topic': `${apns.bundleId}.voip`,
        'apns-push-type': 'voip',
        'apns-priority': '10',
        'apns-expiration': '0',
      });
      req.setTimeout(8000, () => req.close());
      req.on('response', async (headers) => {
        const status = Number(headers[constants.HTTP2_HEADER_STATUS]);
        if (status === 410 || status === 400) await this.forgetToken(deviceId, 'voip');
      });
      req.on('close', () => {
        client.close();
        resolve();
      });
      req.on('error', () => resolve());
      req.end(JSON.stringify(payload));
    });
  }

  /** Jeton d'authentification APNs (ES256), renouvelé toutes les 50 minutes. */
  private apnsToken(): string {
    const apns = this.config.apns!;
    if (this.apnsJwt && Date.now() - this.apnsJwt.at < 50 * 60_000) return this.apnsJwt.token;
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const unsigned = `${enc({ alg: 'ES256', kid: apns.keyId })}.${enc({ iss: apns.teamId, iat: Math.floor(Date.now() / 1000) })}`;
    const signature = sign('sha256', Buffer.from(unsigned), { key: createPrivateKey(apns.keyP8), dsaEncoding: 'ieee-p1363' });
    this.apnsJwt = { token: `${unsigned}.${signature.toString('base64url')}`, at: Date.now() };
    return this.apnsJwt.token;
  }

  private async forgetToken(deviceId: string, kind: 'push' | 'voip'): Promise<void> {
    await this.db
      .update(devices)
      .set(kind === 'push' ? { pushToken: null } : { voipToken: null })
      .where(eq(devices.id, deviceId));
  }
}

@Global()
@Module({ providers: [PushService], exports: [PushService] })
export class PushModule {}
