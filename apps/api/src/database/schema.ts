/**
 * BARODA — schéma de la base PostgreSQL (Drizzle ORM).
 *
 * Règles de confidentialité appliquées par le schéma :
 *  - Le numéro de téléphone n'est jamais stocké en clair : empreinte HMAC (recherche) + copie chiffrée AES-256-GCM.
 *  - Aucune date de naissance, aucun âge : seule la date de la déclaration « 18 ans ou plus » est gardée.
 *  - Aucune table d'appels, de messages, de profils consultés ou de personnes ignorées.
 *  - Les données publiques (profiles) sont séparées des données privées (users, devices, refresh_tokens).
 */
import { sql } from 'drizzle-orm';
import {
  bigint,
  bigserial,
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();

export const userStatus = pgEnum('user_status', ['active', 'suspended']);
export const platform = pgEnum('platform', ['android', 'ios']);
export const reportReason = pgEnum('report_reason', [
  'harassment',
  'inappropriate_call_behavior',
  'fake_profile',
  'scam',
  'seems_minor',
  'shocking_content',
  'other',
]);
export const reportStatus = pgEnum('report_status', ['open', 'in_review', 'resolved', 'dismissed']);
export const adminRole = pgEnum('admin_role', ['super_admin', 'admin', 'moderator', 'support']);

/* ---------- Pays (prêt pour l'international) ---------- */

export const countries = pgTable('countries', {
  code: varchar('code', { length: 2 }).primaryKey(), // ISO 3166-1 : ML
  dialCode: varchar('dial_code', { length: 5 }).notNull(), // +223
  name: varchar('name', { length: 64 }).notNull(),
  timezone: varchar('timezone', { length: 64 }).notNull(), // Africa/Bamako
  nationalNumberLength: integer('national_number_length').notNull(), // 8 au Mali
  enabled: boolean('enabled').notNull().default(false),
});

/* ---------- Données privées ---------- */

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  phoneHash: varchar('phone_hash', { length: 64 }).notNull().unique(),
  phoneEncrypted: text('phone_encrypted').notNull(),
  countryCode: varchar('country_code', { length: 2 })
    .notNull()
    .references(() => countries.code),
  adultDeclaredAt: timestamp('adult_declared_at', { withTimezone: true }).notNull(),
  status: userStatus('status').notNull().default('active'),
  planCode: varchar('plan_code', { length: 16 }).notNull().default('free'),
  recoveryCodeHash: text('recovery_code_hash').notNull(),
  /** Retrait de la découverte en attendant un modérateur (signalement « semble mineur » ou 3 signalements). */
  moderationHold: boolean('moderation_hold').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    installationIdHash: varchar('installation_id_hash', { length: 64 }).notNull(),
    platform: platform('platform').notNull(),
    pushToken: text('push_token'),
    voipToken: text('voip_token'),
    createdAt: createdAt(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('devices_user_installation_uq').on(t.userId, t.installationIdHash),
    index('devices_installation_idx').on(t.installationIdHash),
  ],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    tokenHash: varchar('token_hash', { length: 64 }).notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index('refresh_tokens_device_idx').on(t.deviceId)],
);

/* ---------- Profil public (aucun nom, numéro ni âge) ---------- */

export const profiles = pgTable('profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  pseudonym: varchar('pseudonym', { length: 20 }),
  pseudonymLower: varchar('pseudonym_lower', { length: 20 }).unique(),
  avatarPreset: varchar('avatar_preset', { length: 16 }).notNull().default('a1'),
  photoKey: text('photo_key'), // photo facultative (stockage objet, phase ultérieure)
  bio: varchar('bio', { length: 150 }),
  languages: text('languages').array().notNull().default(sql`'{}'::text[]`),
  availabilityNote: varchar('availability_note', { length: 60 }),
  regionLabel: varchar('region_label', { length: 64 }), // zone approximative, jamais une adresse
  discoverable: boolean('discoverable').notNull().default(true),
  showAvailability: boolean('show_availability').notNull().default(true),
  useLocation: boolean('use_location').notNull().default(false),
  acceptVideo: boolean('accept_video').notNull().default(true),
  photoAfterMatch: boolean('photo_after_match').notNull().default(false),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

/* ---------- Catalogue géré par l'administrateur ---------- */

export const interestCategories = pgTable('interest_categories', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 80 }).notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const interests = pgTable(
  'interests',
  {
    id: serial('id').primaryKey(),
    categoryId: integer('category_id')
      .notNull()
      .references(() => interestCategories.id),
    slug: varchar('slug', { length: 64 }).notNull().unique(),
    name: varchar('name', { length: 80 }).notNull(),
    sort: integer('sort').notNull().default(0),
    active: boolean('active').notNull().default(true),
  },
  (t) => [index('interests_category_idx').on(t.categoryId)],
);

export const userInterests = pgTable(
  'user_interests',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    interestId: integer('interest_id')
      .notNull()
      .references(() => interests.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.interestId] }), index('user_interests_interest_idx').on(t.interestId)],
);

export const connectionTypes = pgTable('connection_types', {
  id: serial('id').primaryKey(),
  slug: varchar('slug', { length: 64 }).notNull().unique(),
  name: varchar('name', { length: 80 }).notNull(),
  sort: integer('sort').notNull().default(0),
  active: boolean('active').notNull().default(true),
});

export const userConnectionTypes = pgTable(
  'user_connection_types',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    typeId: integer('type_id')
      .notNull()
      .references(() => connectionTypes.id, { onDelete: 'cascade' }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.typeId] }), index('user_connection_types_type_idx').on(t.typeId)],
);

/* ---------- Cœur et connexions mutuelles (phase 4) ---------- */

/** Cœur non réciproque : état technique invisible, supprimé dès qu'il devient mutuel ou à expiration. */
export const likes = pgTable(
  'likes',
  {
    fromUser: uuid('from_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    toUser: uuid('to_user')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.fromUser, t.toUser] }), index('likes_to_idx').on(t.toUser)],
);

/** « Mes contacts » : une ligne par paire (user_a < user_b). Ce n'est pas un historique d'échanges. */
export const connections = pgTable(
  'connections',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userA: uuid('user_a')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    userB: uuid('user_b')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('connections_pair_uq').on(t.userA, t.userB),
    index('connections_b_idx').on(t.userB),
    check('connections_order_ck', sql`${t.userA} < ${t.userB}`),
  ],
);

/* ---------- Sécurité (phase 6) ---------- */

export const blocks = pgTable(
  'blocks',
  {
    blockerId: uuid('blocker_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    blockedId: uuid('blocked_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index('blocks_blocked_idx').on(t.blockedId)],
);

export const admins = pgTable('admins', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: varchar('email', { length: 254 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: adminRole('role').notNull(),
  totpSecretEncrypted: text('totp_secret_encrypted'),
  active: boolean('active').notNull().default(true),
  createdAt: createdAt(),
});

/** Jamais de contenu d'appel : motif + description écrite par l'auteur du signalement. */
export const reports = pgTable(
  'reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    reporterId: uuid('reporter_id').references(() => users.id, { onDelete: 'set null' }),
    reportedId: uuid('reported_id').references(() => users.id, { onDelete: 'set null' }),
    reason: reportReason('reason').notNull(),
    description: varchar('description', { length: 500 }),
    status: reportStatus('status').notNull().default('open'),
    priority: boolean('priority').notNull().default(false),
    handledBy: uuid('handled_by').references(() => admins.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (t) => [
    index('reports_status_idx').on(t.status, t.priority),
    index('reports_reported_idx').on(t.reportedId),
    uniqueIndex('reports_open_pair_uq').on(t.reporterId, t.reportedId).where(sql`status IN ('open', 'in_review')`),
  ],
);

/* ---------- Notifications (purgées automatiquement) ---------- */

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: varchar('type', { length: 32 }).notNull(),
    payload: jsonb('payload').notNull().default({}),
    createdAt: createdAt(),
    readAt: timestamp('read_at', { withTimezone: true }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [index('notifications_user_idx').on(t.userId, t.createdAt)],
);

/* ---------- Réglages et administration ---------- */

export const plans = pgTable('plans', {
  code: varchar('code', { length: 16 }).primaryKey(), // free | premium | vip
  name: varchar('name', { length: 40 }).notNull(),
  features: jsonb('features').notNull().default({}),
  active: boolean('active').notNull().default(false),
  sort: integer('sort').notNull().default(0),
});

export const appVersions = pgTable('app_versions', {
  platform: platform('platform').primaryKey(),
  minVersion: varchar('min_version', { length: 20 }).notNull(),
  latestVersion: varchar('latest_version', { length: 20 }).notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
});

export const settings = pgTable('settings', {
  key: varchar('key', { length: 64 }).primaryKey(),
  value: jsonb('value').notNull(),
});

export const adminAuditLog = pgTable(
  'admin_audit_log',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    adminId: uuid('admin_id').references(() => admins.id, { onDelete: 'set null' }),
    action: varchar('action', { length: 64 }).notNull(),
    targetType: varchar('target_type', { length: 32 }),
    targetId: varchar('target_id', { length: 64 }),
    metadata: jsonb('metadata').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('admin_audit_created_idx').on(t.createdAt)],
);

/** Statistiques agrégées par jour, sans aucun identifiant d'utilisateur. */
export const dailyStats = pgTable('daily_stats', {
  day: date('day').primaryKey(),
  signups: integer('signups').notNull().default(0),
  activeUsers: integer('active_users').notNull().default(0),
  mutualConnections: integer('mutual_connections').notNull().default(0),
  calls: integer('calls').notNull().default(0),
  callSeconds: bigint('call_seconds', { mode: 'number' }).notNull().default(0),
});
