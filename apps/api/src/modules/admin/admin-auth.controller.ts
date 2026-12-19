import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Injectable,
  Post,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsOptional, IsString, Length, Matches } from 'class-validator';
import { eq } from 'drizzle-orm';
import Redis from 'ioredis';
import { CryptoService } from '../../common/crypto.service';
import { DB, Database } from '../../database/database.module';
import { admins } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';
import { AdminContext, AdminGuard, CurrentAdmin } from './admin.guard';
import { AuditService } from './audit.service';
import { generateTotpSecret, otpauthUrl, verifyTotp } from './totp';

export class AdminLoginDto {
  @IsEmail() email: string;
  @IsString() @Length(1, 200) password: string;
  @IsOptional() @Matches(/^\d{6}$/) code?: string;
}

export class TotpConfirmDto {
  @IsString() setupToken: string;
  @Matches(/^\d{6}$/) code: string;
}

export class PasswordOnlyDto {
  @IsString() @Length(1, 200) password: string;
}

export class ChangePasswordDto {
  @IsString() @Length(1, 200) currentPassword: string;
  @IsString() @Length(12, 200, { message: 'Le mot de passe doit contenir au moins 12 caractères.' }) newPassword: string;
}

const ADMIN_SESSION = '8h';
const INVALID = 'Adresse e-mail, mot de passe ou code incorrect.';

@Injectable()
export class AdminAuthService {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly jwt: JwtService,
    private readonly crypto: CryptoService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Mot de passe, puis code de double authentification si l'administrateur l'a activée.
   * La double authentification est facultative au démarrage : chacun peut l'activer dans « Mon compte ».
   */
  async login(dto: AdminLoginDto) {
    const [admin] = await this.db.select().from(admins).where(eq(admins.email, dto.email.toLowerCase()));
    const passwordOk = admin ? await this.crypto.verifySecret(dto.password, admin.passwordHash) : false;
    if (!admin || !admin.active || !passwordOk) throw new UnauthorizedException(INVALID);
    if (admin.totpSecretEncrypted) {
      if (!dto.code) return { totpRequired: true };
      if (!verifyTotp(this.crypto.decrypt(admin.totpSecretEncrypted), dto.code)) throw new UnauthorizedException(INVALID);
    }
    await this.audit.log(admin.id, 'admin.login', undefined, { totp: Boolean(admin.totpSecretEncrypted) });
    return this.session(admin.id, admin.email, admin.role);
  }

  /** Début de l'activation de la double authentification (depuis « Mon compte »). */
  async startTotp(adminId: string) {
    const [admin] = await this.db.select().from(admins).where(eq(admins.id, adminId));
    const secret = generateTotpSecret();
    await this.redis.set(`admin_totp_setup:${admin.id}`, this.crypto.encrypt(secret), 'EX', 600);
    const setupToken = await this.jwt.signAsync({ sub: admin.id, typ: 'admin_setup' }, { expiresIn: 600, audience: 'baroda-admin' });
    return { setupToken, secret, otpauthUrl: otpauthUrl(secret, admin.email) };
  }

  async security(adminId: string) {
    const [admin] = await this.db.select().from(admins).where(eq(admins.id, adminId));
    return { totpEnabled: Boolean(admin?.totpSecretEncrypted) };
  }

  /** Désactivation : mot de passe actuel exigé. */
  async disableTotp(adminId: string, password: string) {
    const [admin] = await this.db.select().from(admins).where(eq(admins.id, adminId));
    if (!(await this.crypto.verifySecret(password, admin.passwordHash))) throw new UnauthorizedException('Mot de passe incorrect.');
    await this.db.update(admins).set({ totpSecretEncrypted: null }).where(eq(admins.id, adminId));
    await this.audit.log(adminId, 'admin.totp_disabled', { type: 'admin', id: adminId });
  }

  async confirmTotp(dto: TotpConfirmDto) {
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(dto.setupToken, { audience: 'baroda-admin' });
    } catch {
      throw new UnauthorizedException('Configuration expirée : reconnectez-vous.');
    }
    if (payload.typ !== 'admin_setup') throw new UnauthorizedException('Configuration expirée : reconnectez-vous.');
    const pending = await this.redis.get(`admin_totp_setup:${payload.sub}`);
    if (!pending) throw new UnauthorizedException('Configuration expirée : reconnectez-vous.');
    if (!verifyTotp(this.crypto.decrypt(pending), dto.code)) throw new UnauthorizedException('Code incorrect.');
    const [admin] = await this.db
      .update(admins)
      .set({ totpSecretEncrypted: pending })
      .where(eq(admins.id, payload.sub))
      .returning();
    await this.redis.del(`admin_totp_setup:${payload.sub}`);
    await this.audit.log(admin.id, 'admin.totp_enabled', { type: 'admin', id: admin.id });
    return this.session(admin.id, admin.email, admin.role);
  }

  async changePassword(adminId: string, dto: ChangePasswordDto) {
    const [admin] = await this.db.select().from(admins).where(eq(admins.id, adminId));
    if (!(await this.crypto.verifySecret(dto.currentPassword, admin.passwordHash))) {
      throw new UnauthorizedException('Mot de passe actuel incorrect.');
    }
    await this.db
      .update(admins)
      .set({ passwordHash: await this.crypto.hashSecret(dto.newPassword) })
      .where(eq(admins.id, adminId));
    await this.audit.log(adminId, 'admin.password_changed', { type: 'admin', id: adminId });
  }

  private async session(id: string, email: string, role: string) {
    const accessToken = await this.jwt.signAsync(
      { sub: id, typ: 'admin' },
      { expiresIn: ADMIN_SESSION, audience: 'baroda-admin' },
    );
    return { accessToken, admin: { id, email, role } };
  }
}

@Controller('admin/auth')
export class AdminAuthController {
  constructor(private readonly auth: AdminAuthService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  login(@Body() dto: AdminLoginDto) {
    return this.auth.login(dto);
  }

  @Post('totp/confirm')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  confirm(@Body() dto: TotpConfirmDto) {
    return this.auth.confirmTotp(dto);
  }

  @Get('me')
  @UseGuards(AdminGuard)
  me(@CurrentAdmin() admin: AdminContext) {
    return admin;
  }

  @Get('security')
  @UseGuards(AdminGuard)
  security(@CurrentAdmin() admin: AdminContext) {
    return this.auth.security(admin.adminId);
  }

  @Post('totp/start')
  @HttpCode(200)
  @UseGuards(AdminGuard)
  startTotp(@CurrentAdmin() admin: AdminContext) {
    return this.auth.startTotp(admin.adminId);
  }

  @Post('totp/disable')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  @Throttle({ default: { limit: 10, ttl: 900_000 } })
  async disableTotp(@CurrentAdmin() admin: AdminContext, @Body() dto: PasswordOnlyDto) {
    await this.auth.disableTotp(admin.adminId, dto.password);
  }

  @Post('password')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  async password(@CurrentAdmin() admin: AdminContext, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(admin.adminId, dto);
  }
}
