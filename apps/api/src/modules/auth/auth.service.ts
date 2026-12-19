import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq, isNull } from 'drizzle-orm';
import { isUniqueViolation } from '../../common/content-rules';
import { CryptoService } from '../../common/crypto.service';
import { toE164 } from '../../common/phone';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { DB, Database } from '../../database/database.module';
import { countries, devices, profiles, refreshTokens, users } from '../../database/schema';
import { StatsService } from '../stats/stats.service';
import { LoginDto, RecoverDto, RegisterDto } from './dto/auth.dto';

export interface SessionTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];

const LOGIN_REFUSED =
  "Connexion impossible depuis cet appareil. Utilisez votre code de récupération pour vous connecter sur un nouveau téléphone.";

@Injectable()
export class AuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly stats: StatsService,
  ) {}

  /** Inscription par numéro de téléphone + déclaration 18+ (sans code SMS, sans pièce d'identité). */
  async register(dto: RegisterDto) {
    const e164 = await this.normalizePhone(dto.countryCode, dto.phoneNumber);
    const phoneHash = this.crypto.phoneHash(e164);
    const installationHash = this.crypto.installationHash(dto.installationId);
    const recoveryCode = this.crypto.generateRecoveryCode();
    const recoveryCodeHash = await this.crypto.hashSecret(this.crypto.normalizeRecoveryCode(recoveryCode));

    const [existingPhone] = await this.db.select({ id: users.id }).from(users).where(eq(users.phoneHash, phoneHash));
    if (existingPhone) {
      throw new ConflictException(
        'Ce numéro a déjà un compte BARODA. Connectez-vous, ou utilisez votre code de récupération sur un nouveau téléphone.',
      );
    }
    const [existingDevice] = await this.db
      .select({ id: devices.id })
      .from(devices)
      .where(eq(devices.installationIdHash, installationHash));
    if (existingDevice) {
      throw new ConflictException('Cet appareil est déjà lié à un compte BARODA.');
    }

    try {
      const result = await this.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            phoneHash,
            phoneEncrypted: this.crypto.encrypt(e164),
            countryCode: dto.countryCode.toUpperCase(),
            adultDeclaredAt: new Date(),
            recoveryCodeHash,
          })
          .returning({ id: users.id });
        await tx.insert(profiles).values({ userId: user.id });
        const [device] = await tx
          .insert(devices)
          .values({ userId: user.id, installationIdHash: installationHash, platform: dto.platform })
          .returning({ id: devices.id });
        const tokens = await this.issueTokens(tx, user.id, device.id);
        return { ...tokens, recoveryCode, user: { id: user.id, onboardingComplete: false } };
      });
      await this.stats.increment('signups');
      return result;
    } catch (e: unknown) {
      if (isUniqueViolation(e)) {
        throw new ConflictException('Ce numéro a déjà un compte BARODA.');
      }
      throw e;
    }
  }

  /** Connexion sur un appareil déjà connu du compte (réinstallation, session expirée). */
  async login(dto: LoginDto) {
    const e164 = await this.normalizePhone(dto.countryCode, dto.phoneNumber);
    const [row] = await this.db
      .select({ userId: users.id, deviceId: devices.id, status: users.status })
      .from(users)
      .innerJoin(
        devices,
        and(eq(devices.userId, users.id), eq(devices.installationIdHash, this.crypto.installationHash(dto.installationId))),
      )
      .where(eq(users.phoneHash, this.crypto.phoneHash(e164)));
    if (!row) throw new UnauthorizedException(LOGIN_REFUSED);
    if (row.status !== 'active') throw new UnauthorizedException('Ce compte est suspendu.');
    return this.db.transaction(async (tx) => {
      await tx.update(devices).set({ lastUsedAt: new Date() }).where(eq(devices.id, row.deviceId));
      return this.issueTokens(tx, row.userId, row.deviceId);
    });
  }

  /** Nouveau téléphone : numéro + code de récupération. Le code est remplacé par un nouveau à chaque usage. */
  async recover(dto: RecoverDto) {
    const e164 = await this.normalizePhone(dto.countryCode, dto.phoneNumber);
    const [user] = await this.db
      .select({ id: users.id, status: users.status, recoveryCodeHash: users.recoveryCodeHash })
      .from(users)
      .where(eq(users.phoneHash, this.crypto.phoneHash(e164)));
    const valid =
      user && (await this.crypto.verifySecret(this.crypto.normalizeRecoveryCode(dto.recoveryCode), user.recoveryCodeHash));
    if (!user || !valid) throw new UnauthorizedException('Numéro ou code de récupération incorrect.');
    if (user.status !== 'active') throw new UnauthorizedException('Ce compte est suspendu.');

    const installationHash = this.crypto.installationHash(dto.installationId);
    const [otherAccount] = await this.db
      .select({ userId: devices.userId })
      .from(devices)
      .where(eq(devices.installationIdHash, installationHash));
    if (otherAccount && otherAccount.userId !== user.id) {
      throw new ConflictException('Cet appareil est déjà lié à un autre compte BARODA.');
    }
    const newCode = this.crypto.generateRecoveryCode();
    const newHash = await this.crypto.hashSecret(this.crypto.normalizeRecoveryCode(newCode));

    return this.db.transaction(async (tx) => {
      await tx.update(users).set({ recoveryCodeHash: newHash, updatedAt: new Date() }).where(eq(users.id, user.id));
      // L'appareil récupéré devient le seul appareil du compte : les anciennes sessions sont fermées.
      await tx.delete(devices).where(eq(devices.userId, user.id));
      const [device] = await tx
        .insert(devices)
        .values({ userId: user.id, installationIdHash: installationHash, platform: dto.platform })
        .returning({ id: devices.id });
      const tokens = await this.issueTokens(tx, user.id, device.id);
      return { ...tokens, recoveryCode: newCode };
    });
  }

  /** Rotation : chaque jeton de renouvellement ne sert qu'une fois. Une réutilisation ferme la session de l'appareil. */
  async refresh(refreshToken: string): Promise<SessionTokens> {
    const tokenHash = this.crypto.sha256(refreshToken);
    const [row] = await this.db.select().from(refreshTokens).where(eq(refreshTokens.tokenHash, tokenHash));
    if (!row) throw new UnauthorizedException('Session expirée.');
    if (row.revokedAt) {
      await this.revokeDevice(row.deviceId);
      throw new UnauthorizedException('Session expirée.');
    }
    if (row.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException('Session expirée.');
    const [user] = await this.db.select({ status: users.status }).from(users).where(eq(users.id, row.userId));
    if (!user || user.status !== 'active') throw new UnauthorizedException('Session expirée.');

    return this.db.transaction(async (tx) => {
      const revoked = await tx
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.revokedAt)))
        .returning({ id: refreshTokens.id });
      if (revoked.length === 0) throw new UnauthorizedException('Session expirée.');
      return this.issueTokens(tx, row.userId, row.deviceId);
    });
  }

  async logout(deviceId: string): Promise<void> {
    await this.revokeDevice(deviceId);
  }

  private async revokeDevice(deviceId: string): Promise<void> {
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.deviceId, deviceId), isNull(refreshTokens.revokedAt)));
  }

  private async issueTokens(tx: Tx, userId: string, deviceId: string): Promise<SessionTokens> {
    const refreshToken = this.crypto.randomToken(32);
    await tx.insert(refreshTokens).values({
      userId,
      deviceId,
      tokenHash: this.crypto.sha256(refreshToken),
      expiresAt: new Date(Date.now() + this.config.refreshTokenTtlDays * 86_400_000),
    });
    const accessToken = await this.jwt.signAsync(
      { sub: userId, did: deviceId, typ: 'access' },
      { expiresIn: this.config.accessTokenTtlSeconds },
    );
    return { accessToken, refreshToken, expiresIn: this.config.accessTokenTtlSeconds };
  }

  private async normalizePhone(countryCode: string, phoneNumber: string): Promise<string> {
    const [country] = await this.db.select().from(countries).where(eq(countries.code, countryCode.toUpperCase()));
    if (!country || !country.enabled) {
      throw new BadRequestException("BARODA n'est pas encore disponible dans ce pays.");
    }
    const e164 = toE164(phoneNumber, country);
    if (!e164) {
      throw new BadRequestException(
        `Numéro invalide : saisissez les ${country.nationalNumberLength} chiffres de votre numéro (${country.dialCode}).`,
      );
    }
    return e164;
  }
}
