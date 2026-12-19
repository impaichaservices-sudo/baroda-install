import { Global, Inject, Injectable, Logger, Module } from '@nestjs/common';
import { APP_CONFIG, AppConfig } from '../config/configuration';
import { CryptoService } from './crypto.service';
import { SettingsService } from './settings.service';

export interface LivekitConfig {
  url: string;
  apiKey: string;
  apiSecret: string;
}
export interface FcmConfig {
  projectId: string;
  serviceAccount: Record<string, string>;
}

/** Ce que le panneau d'administration peut voir : jamais les secrets eux-mêmes. */
export interface IntegrationsStatus {
  livekit: { configured: boolean; source: 'admin' | 'server' | null; url?: string; apiKey?: string };
  fcm: { configured: boolean; source: 'admin' | 'server' | null; projectId?: string; clientEmail?: string };
}

const KEY = 'integrations';
type Stored = { livekit?: string; fcm?: string };

/**
 * Clés des services externes (LiveKit, Firebase).
 * Elles peuvent être saisies dans le panneau d'administration (chiffrées en base avec DATA_ENCRYPTION_KEY)
 * ou fournies par le fichier .env du serveur. Les valeurs du panneau sont prioritaires.
 */
@Injectable()
export class IntegrationsService {
  private readonly logger = new Logger('Integrations');

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly settings: SettingsService,
    private readonly crypto: CryptoService,
  ) {}

  async livekit(): Promise<LivekitConfig | undefined> {
    return (await this.fromAdmin<LivekitConfig>('livekit')) ?? this.config.livekit;
  }

  async fcm(): Promise<FcmConfig | undefined> {
    return (await this.fromAdmin<FcmConfig>('fcm')) ?? this.config.fcm;
  }

  async status(): Promise<IntegrationsStatus> {
    const [lkAdmin, fcmAdmin] = await Promise.all([this.fromAdmin<LivekitConfig>('livekit'), this.fromAdmin<FcmConfig>('fcm')]);
    const lk = lkAdmin ?? this.config.livekit;
    const fcm = fcmAdmin ?? this.config.fcm;
    return {
      livekit: lk
        ? { configured: true, source: lkAdmin ? 'admin' : 'server', url: lk.url, apiKey: lk.apiKey }
        : { configured: false, source: null },
      fcm: fcm
        ? { configured: true, source: fcmAdmin ? 'admin' : 'server', projectId: fcm.projectId, clientEmail: fcm.serviceAccount.client_email }
        : { configured: false, source: null },
    };
  }

  async setLivekit(value: LivekitConfig | null): Promise<void> {
    await this.save('livekit', value);
  }

  async setFcm(value: FcmConfig | null): Promise<void> {
    await this.save('fcm', value);
  }

  private async fromAdmin<T>(name: keyof Stored): Promise<T | undefined> {
    const stored = ((await this.settings.get(KEY)) as Stored | null) ?? {};
    const payload = stored[name];
    if (!payload) return undefined;
    try {
      return JSON.parse(this.crypto.decrypt(payload)) as T;
    } catch {
      this.logger.error(`Clés ${name} illisibles (DATA_ENCRYPTION_KEY a-t-elle changé ?)`);
      return undefined;
    }
  }

  private async save(name: keyof Stored, value: unknown | null): Promise<void> {
    const stored = { ...(((await this.settings.get(KEY)) as Stored | null) ?? {}) };
    if (value === null) delete stored[name];
    else stored[name] = this.crypto.encrypt(JSON.stringify(value));
    await this.settings.set(KEY, stored);
  }
}

@Global()
@Module({ providers: [IntegrationsService, CryptoService], exports: [IntegrationsService] })
export class IntegrationsModule {}
