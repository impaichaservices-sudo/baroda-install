/**
 * Lecture et validation de la configuration. L'API refuse de démarrer si un secret manque :
 * mieux vaut un arrêt clair qu'un serveur qui tourne avec des clés vides.
 */
export interface AppConfig {
  nodeEnv: string;
  port: number;
  databaseUrl: string;
  redisUrl: string;
  jwtAccessSecret: string;
  phoneHashKey: string;
  dataEncryptionKey: Buffer;
  accessTokenTtlSeconds: number;
  refreshTokenTtlDays: number;
  /** Adresse du panneau d'administration (CORS). Vide = aucun site Web autorisé. */
  adminOrigin?: string;
  /** Si renseignée, seule cette adresse peut créer le premier Super Admin depuis le panneau. */
  adminSetupEmail?: string;
  /** Dossier (lecture seule) où le serveur dépose la clé de déploiement et l'état des mises à jour. */
  serverInfoDir?: string;
  /** Serveur média LiveKit. Sans ces trois valeurs, les appels répondent « non configurés ». */
  livekit?: { url: string; apiKey: string; apiSecret: string };
  /** Durée de sonnerie avant « pas de réponse ». */
  ringTimeoutMs: number;
  /** Notifications push. Sans configuration, elles sont simplement désactivées. */
  fcm?: { projectId: string; serviceAccount: Record<string, string> };
  apns?: { keyId: string; teamId: string; keyP8: string; bundleId: string; production: boolean };
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value || value.trim() === '') {
    throw new Error(`Configuration manquante : ${name} (voir .env.example)`);
  }
  return value;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const jwtAccessSecret = required(env, 'JWT_ACCESS_SECRET');
  const phoneHashKey = required(env, 'PHONE_HASH_KEY');
  if (jwtAccessSecret.length < 32 || phoneHashKey.length < 32) {
    throw new Error('JWT_ACCESS_SECRET et PHONE_HASH_KEY doivent faire au moins 32 caractères');
  }
  const dataEncryptionKey = Buffer.from(required(env, 'DATA_ENCRYPTION_KEY'), 'base64');
  if (dataEncryptionKey.length !== 32) {
    throw new Error('DATA_ENCRYPTION_KEY doit contenir exactement 32 octets encodés en base64');
  }
  return {
    nodeEnv: env.NODE_ENV ?? 'development',
    port: Number(env.PORT ?? 3000),
    databaseUrl: required(env, 'DATABASE_URL'),
    redisUrl: required(env, 'REDIS_URL'),
    jwtAccessSecret,
    phoneHashKey,
    dataEncryptionKey,
    accessTokenTtlSeconds: Number(env.ACCESS_TOKEN_TTL_SECONDS ?? 900),
    refreshTokenTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS ?? 60),
    adminOrigin: env.ADMIN_ORIGIN || undefined,
    adminSetupEmail: env.ADMIN_SETUP_EMAIL?.trim().toLowerCase() || undefined,
    serverInfoDir: env.SERVER_INFO_DIR || undefined,
    livekit:
      env.LIVEKIT_URL && env.LIVEKIT_API_KEY && env.LIVEKIT_API_SECRET
        ? { url: env.LIVEKIT_URL, apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET }
        : undefined,
    ringTimeoutMs: Number(env.CALL_RING_TIMEOUT_SECONDS ?? 45) * 1000,
    fcm:
      env.FCM_PROJECT_ID && env.FCM_SERVICE_ACCOUNT_BASE64
        ? {
            projectId: env.FCM_PROJECT_ID,
            serviceAccount: JSON.parse(Buffer.from(env.FCM_SERVICE_ACCOUNT_BASE64, 'base64').toString('utf8')),
          }
        : undefined,
    apns:
      env.APNS_KEY_ID && env.APNS_TEAM_ID && env.APNS_KEY_P8_BASE64 && env.APNS_BUNDLE_ID
        ? {
            keyId: env.APNS_KEY_ID,
            teamId: env.APNS_TEAM_ID,
            keyP8: Buffer.from(env.APNS_KEY_P8_BASE64, 'base64').toString('utf8'),
            bundleId: env.APNS_BUNDLE_ID,
            production: env.APNS_PRODUCTION === 'true',
          }
        : undefined,
  };
}

export const APP_CONFIG = Symbol('APP_CONFIG');
