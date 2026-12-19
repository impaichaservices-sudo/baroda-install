import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsString, Length, Matches } from 'class-validator';
import { sql } from 'drizzle-orm';
import { RoomServiceClient } from 'livekit-server-sdk';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CryptoService } from '../../common/crypto.service';
import { FcmConfig, IntegrationsService } from '../../common/integrations.service';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { DB, Database } from '../../database/database.module';
import { admins } from '../../database/schema';
import { AdminContext, AdminGuard, CurrentAdmin, Roles } from './admin.guard';
import { AuditService } from './audit.service';

export class SetupDto {
  @IsEmail() email: string;
  @IsString() @Length(12, 200, { message: 'Le mot de passe doit contenir au moins 12 caractères.' }) password: string;
}

export class LivekitDto {
  @Matches(/^wss?:\/\/[a-z0-9.-]+(:\d+)?\/?$/i, { message: 'Adresse attendue : wss://votre-projet.livekit.cloud' })
  url: string;
  @IsString() @Length(4, 200) apiKey: string;
  @IsString() @Length(8, 400) apiSecret: string;
}

export class FcmDto {
  /** Contenu complet du fichier JSON du compte de service Firebase. */
  @IsString() @Length(50, 20_000) serviceAccountJson: string;
}

/**
 * Mise en route sans terminal :
 *  - création du premier Super Admin depuis le panneau (uniquement tant qu'aucun administrateur n'existe) ;
 *  - saisie des clés LiveKit et Firebase (chiffrées en base) ;
 *  - affichage des clés à sauvegarder hors du serveur.
 */
@Controller('admin')
export class AdminSystemController {
  constructor(
    @Inject(DB) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly crypto: CryptoService,
    private readonly integrations: IntegrationsService,
    private readonly audit: AuditService,
  ) {}

  @Get('setup')
  async setupStatus() {
    const [{ n }] = await this.db.select({ n: sql<number>`count(*)::int` }).from(admins);
    return { needed: n === 0 };
  }

  @Post('setup')
  @HttpCode(201)
  @Throttle({ default: { limit: 5, ttl: 900_000 } })
  async setup(@Body() dto: SetupDto) {
    const email = dto.email.toLowerCase();
    if (this.config.adminSetupEmail && email !== this.config.adminSetupEmail) {
      throw new ForbiddenException('Cette adresse ne peut pas créer le compte propriétaire.');
    }
    const passwordHash = await this.crypto.hashSecret(dto.password);
    const created = await this.db.transaction(async (tx) => {
      // Verrou : deux demandes simultanées ne peuvent pas créer deux propriétaires.
      await tx.execute(sql`select pg_advisory_xact_lock(4242001)`);
      const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(admins);
      if (n > 0) return null;
      const [admin] = await tx.insert(admins).values({ email, passwordHash, role: 'super_admin' }).returning({ id: admins.id });
      return admin;
    });
    if (!created) throw new ConflictException('Le compte propriétaire existe déjà : connectez-vous.');
    await this.audit.log(created.id, 'admin.setup', { type: 'admin', id: created.id });
    return { ok: true };
  }

  @Get('integrations')
  @UseGuards(AdminGuard)
  @Roles() // Super Admin seulement
  integrationsStatus() {
    return this.integrations.status();
  }

  @Put('integrations/livekit')
  @UseGuards(AdminGuard)
  @Roles()
  async setLivekit(@CurrentAdmin() admin: AdminContext, @Body() dto: LivekitDto) {
    const value = { url: dto.url.replace(/\/$/, ''), apiKey: dto.apiKey.trim(), apiSecret: dto.apiSecret.trim() };
    const check = await this.checkLivekit(value.url, value.apiKey, value.apiSecret);
    await this.integrations.setLivekit(value);
    await this.audit.log(admin.adminId, 'integrations.livekit_updated', undefined, { url: value.url, check });
    return { saved: true, check, status: await this.integrations.status() };
  }

  @Delete('integrations/livekit')
  @UseGuards(AdminGuard)
  @Roles()
  async clearLivekit(@CurrentAdmin() admin: AdminContext) {
    await this.integrations.setLivekit(null);
    await this.audit.log(admin.adminId, 'integrations.livekit_removed');
    return this.integrations.status();
  }

  @Put('integrations/fcm')
  @UseGuards(AdminGuard)
  @Roles()
  async setFcm(@CurrentAdmin() admin: AdminContext, @Body() dto: FcmDto) {
    let account: Record<string, string>;
    try {
      account = JSON.parse(dto.serviceAccountJson.trim());
    } catch {
      throw new BadRequestException('Le contenu n’est pas un fichier JSON valide.');
    }
    if (account?.type !== 'service_account' || !account.project_id || !account.client_email || !account.private_key) {
      throw new BadRequestException('Ce fichier n’est pas une clé de compte de service Firebase (type, project_id, client_email, private_key).');
    }
    const value: FcmConfig = { projectId: account.project_id, serviceAccount: account };
    await this.integrations.setFcm(value);
    await this.audit.log(admin.adminId, 'integrations.fcm_updated', undefined, { projectId: value.projectId });
    return { saved: true, status: await this.integrations.status() };
  }

  @Delete('integrations/fcm')
  @UseGuards(AdminGuard)
  @Roles()
  async clearFcm(@CurrentAdmin() admin: AdminContext) {
    await this.integrations.setFcm(null);
    await this.audit.log(admin.adminId, 'integrations.fcm_removed');
    return this.integrations.status();
  }

  /** Clés sans lesquelles les numéros chiffrés sont irrécupérables : à copier hors du serveur. */
  @Get('system/recovery-keys')
  @UseGuards(AdminGuard)
  @Roles()
  async recoveryKeys(@CurrentAdmin() admin: AdminContext) {
    await this.audit.log(admin.adminId, 'system.recovery_keys_viewed');
    return {
      PHONE_HASH_KEY: this.config.phoneHashKey,
      DATA_ENCRYPTION_KEY: this.config.dataEncryptionKey.toString('base64'),
    };
  }

  /** Mises à jour automatiques : dépôt suivi, clé de déploiement (publique) à ajouter sur GitHub, dernier état. */
  @Get('system/updates')
  @UseGuards(AdminGuard)
  @Roles()
  async updates() {
    const dir = this.config.serverInfoDir;
    if (!dir) return { available: false };
    const read = (name: string) => readFile(join(dir, name), 'utf8').then((v) => v.trim()).catch(() => null);
    const [deployKey, repo, statusRaw] = await Promise.all([read('deploy_key.pub'), read('repo.txt'), read('update-status.json')]);
    let status: Record<string, string> | null = null;
    try {
      status = statusRaw ? JSON.parse(statusRaw) : null;
    } catch {
      status = null;
    }
    return { available: true, repo, deployKey, status };
  }

  /** Vérifie les clés auprès de LiveKit (liste des salles). N'empêche pas l'enregistrement. */
  private async checkLivekit(url: string, apiKey: string, apiSecret: string): Promise<'ok' | 'invalid_keys' | 'unreachable'> {
    try {
      const client = new RoomServiceClient(url.replace(/^ws/, 'http'), apiKey, apiSecret);
      await Promise.race([client.listRooms(), new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 6000))]);
      return 'ok';
    } catch (e) {
      const msg = String((e as Error)?.message ?? e);
      return /401|unauthori|invalid/i.test(msg) ? 'invalid_keys' : 'unreachable';
    }
  }
}
