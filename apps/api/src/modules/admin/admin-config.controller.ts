import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Inject,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { asc, desc, eq } from 'drizzle-orm';
import { isUniqueViolation } from '../../common/content-rules';
import { CryptoService } from '../../common/crypto.service';
import { SettingsService } from '../../common/settings.service';
import { DB, Database } from '../../database/database.module';
import {
  adminAuditLog,
  admins,
  appVersions,
  connectionTypes,
  countries,
  interestCategories,
  interests,
  plans,
} from '../../database/schema';
import { AdminContext, AdminGuard, CurrentAdmin, Roles } from './admin.guard';
import { AuditService } from './audit.service';

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const VERSION = /^\d+\.\d+\.\d+$/;

export class CategoryDto {
  @IsString() @Length(2, 80) name: string;
  @IsString() @Matches(SLUG) @MaxLength(64) slug: string;
  @IsOptional() @IsInt() sort?: number;
}
export class UpdateCatalogItemDto {
  @IsOptional() @IsString() @Length(2, 80) name?: string;
  @IsOptional() @IsInt() sort?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}
export class InterestDto extends CategoryDto {
  @IsInt() categoryId: number;
}
export class RetentionDto {
  @IsInt() @Min(1) @Max(365) likeExpiryDays: number;
  @IsInt() @Min(1) @Max(90) notificationRetentionDays: number;
  @IsInt() @Min(1) @Max(365) technicalLogRetentionDays: number;
}
export class CountryDto {
  @IsBoolean() enabled: boolean;
}
export class NewCountryDto {
  @IsString() @Matches(/^[A-Z]{2}$/) code: string;
  @IsString() @Matches(/^\+\d{1,4}$/) dialCode: string;
  @IsString() @Length(2, 64) name: string;
  @IsString() @MaxLength(64) timezone: string;
  @IsInt() @Min(6) @Max(12) nationalNumberLength: number;
}
export class PlanDto {
  @IsOptional() @IsString() @Length(2, 40) name?: string;
  @IsOptional() @IsBoolean() active?: boolean;
  /** Fonctionnalités payantes configurables (ex. { "dailyLikes": 100 }). Blocage et signalement restent gratuits. */
  @IsOptional() @IsObject() features?: Record<string, unknown>;
}
export class VersionDto {
  @Matches(VERSION) minVersion: string;
  @Matches(VERSION) latestVersion: string;
}
export class NewAdminDto {
  @IsEmail() email: string;
  @IsIn(['admin', 'moderator', 'support', 'super_admin']) role: 'admin' | 'moderator' | 'support' | 'super_admin';
}
export class UpdateAdminDto {
  @IsOptional() @IsIn(['admin', 'moderator', 'support', 'super_admin']) role?: 'admin' | 'moderator' | 'support' | 'super_admin';
  @IsOptional() @IsBoolean() active?: boolean;
  @IsOptional() @IsBoolean() resetTotp?: boolean;
}
export class AuditQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
}
class RetentionWrapper {
  @ValidateNested() @Type(() => RetentionDto) retention: RetentionDto;
}

@Controller('admin')
@UseGuards(AdminGuard)
export class AdminConfigController {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
    private readonly crypto: CryptoService,
  ) {}

  /* ---------- Catalogue (catégories, centres d'intérêt, types de connexion) ---------- */

  @Get('catalog')
  @Roles('admin', 'moderator', 'support')
  async catalog() {
    const [cats, items, types] = await Promise.all([
      this.db.select().from(interestCategories).orderBy(asc(interestCategories.sort)),
      this.db.select().from(interests).orderBy(asc(interests.sort)),
      this.db.select().from(connectionTypes).orderBy(asc(connectionTypes.sort)),
    ]);
    return {
      categories: cats.map((c) => ({ ...c, interests: items.filter((i) => i.categoryId === c.id) })),
      connectionTypes: types,
    };
  }

  @Post('categories')
  @Roles('admin')
  async createCategory(@CurrentAdmin() a: AdminContext, @Body() dto: CategoryDto) {
    const [row] = await this.insertOrConflict(() => this.db.insert(interestCategories).values(dto).returning());
    await this.audit.log(a.adminId, 'catalog.category_create', { type: 'category', id: row.id }, { ...dto });
    return row;
  }

  @Patch('categories/:id')
  @Roles('admin')
  async updateCategory(@CurrentAdmin() a: AdminContext, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCatalogItemDto) {
    const [row] = await this.db.update(interestCategories).set(dto).where(eq(interestCategories.id, id)).returning();
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'catalog.category_update', { type: 'category', id }, { ...dto });
    return row;
  }

  @Post('interests')
  @Roles('admin')
  async createInterest(@CurrentAdmin() a: AdminContext, @Body() dto: InterestDto) {
    const [cat] = await this.db.select().from(interestCategories).where(eq(interestCategories.id, dto.categoryId));
    if (!cat) throw new BadRequestException('Catégorie inconnue.');
    const [row] = await this.insertOrConflict(() => this.db.insert(interests).values(dto).returning());
    await this.audit.log(a.adminId, 'catalog.interest_create', { type: 'interest', id: row.id }, { ...dto });
    return row;
  }

  /** Désactiver un centre d'intérêt le retire du catalogue et des profils publics, sans effacer les choix des membres. */
  @Patch('interests/:id')
  @Roles('admin')
  async updateInterest(@CurrentAdmin() a: AdminContext, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCatalogItemDto) {
    const [row] = await this.db.update(interests).set(dto).where(eq(interests.id, id)).returning();
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'catalog.interest_update', { type: 'interest', id }, { ...dto });
    return row;
  }

  @Patch('connection-types/:id')
  @Roles('admin')
  async updateType(@CurrentAdmin() a: AdminContext, @Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCatalogItemDto) {
    const [row] = await this.db.update(connectionTypes).set(dto).where(eq(connectionTypes.id, id)).returning();
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'catalog.type_update', { type: 'connection_type', id }, { ...dto });
    return row;
  }

  /* ---------- Réglages (Super Admin) ---------- */

  @Get('settings')
  @Roles('admin')
  async getSettings() {
    return { retention: await this.settings.retention() };
  }

  @Put('settings')
  @Roles() // Super Admin seulement
  async putSettings(@CurrentAdmin() a: AdminContext, @Body() dto: RetentionWrapper) {
    await this.settings.set('retention', dto.retention);
    await this.audit.log(a.adminId, 'settings.update', { type: 'settings', id: 'retention' }, { ...dto.retention });
    return this.getSettings();
  }

  @Get('countries')
  @Roles('admin')
  countries() {
    return this.db.select().from(countries).orderBy(asc(countries.name));
  }

  @Post('countries')
  @Roles()
  async addCountry(@CurrentAdmin() a: AdminContext, @Body() dto: NewCountryDto) {
    const [row] = await this.insertOrConflict(() => this.db.insert(countries).values({ ...dto, enabled: false }).returning());
    await this.audit.log(a.adminId, 'country.create', { type: 'country', id: dto.code }, { ...dto });
    return row;
  }

  @Patch('countries/:code')
  @Roles()
  async updateCountry(@CurrentAdmin() a: AdminContext, @Param('code') code: string, @Body() dto: CountryDto) {
    const [row] = await this.db.update(countries).set(dto).where(eq(countries.code, code.toUpperCase())).returning();
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'country.update', { type: 'country', id: code }, { ...dto });
    return row;
  }

  @Get('plans')
  @Roles('admin')
  plans() {
    return this.db.select().from(plans).orderBy(asc(plans.sort));
  }

  @Patch('plans/:code')
  @Roles()
  async updatePlan(@CurrentAdmin() a: AdminContext, @Param('code') code: string, @Body() dto: PlanDto) {
    if (dto.features && ['block', 'report', 'blocking', 'reporting'].some((k) => k in dto.features!)) {
      throw new BadRequestException('Le blocage et le signalement restent gratuits pour tous.');
    }
    const [row] = await this.db.update(plans).set(dto).where(eq(plans.code, code)).returning();
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'plan.update', { type: 'plan', id: code }, { ...dto });
    return row;
  }

  @Get('app-versions')
  @Roles('admin')
  versions() {
    return this.db.select().from(appVersions);
  }

  @Put('app-versions/:platform')
  @Roles('admin')
  async putVersion(@CurrentAdmin() a: AdminContext, @Param('platform') platform: string, @Body() dto: VersionDto) {
    if (platform !== 'android' && platform !== 'ios') throw new NotFoundException();
    const [row] = await this.db
      .insert(appVersions)
      .values({ platform, ...dto })
      .onConflictDoUpdate({ target: appVersions.platform, set: { ...dto, updatedAt: new Date() } })
      .returning();
    await this.audit.log(a.adminId, 'app_version.update', { type: 'app_version', id: platform }, { ...dto });
    return row;
  }

  /* ---------- Équipe et audit ---------- */

  @Get('admins')
  @Roles()
  team() {
    return this.db
      .select({ id: admins.id, email: admins.email, role: admins.role, active: admins.active, createdAt: admins.createdAt })
      .from(admins)
      .orderBy(asc(admins.email));
  }

  /** Crée un administrateur avec un mot de passe provisoire, affiché une seule fois. */
  @Post('admins')
  @Roles()
  async createAdmin(@CurrentAdmin() a: AdminContext, @Body() dto: NewAdminDto) {
    const temporaryPassword = this.crypto.randomToken(12);
    const [row] = await this.insertOrConflict(() =>
      this.db
        .insert(admins)
        .values({ email: dto.email.toLowerCase(), role: dto.role, passwordHash: '' })
        .returning({ id: admins.id, email: admins.email, role: admins.role }),
    );
    await this.db
      .update(admins)
      .set({ passwordHash: await this.crypto.hashSecret(temporaryPassword) })
      .where(eq(admins.id, row.id));
    await this.audit.log(a.adminId, 'admin.create', { type: 'admin', id: row.id }, { email: row.email, role: row.role });
    return { ...row, temporaryPassword };
  }

  @Patch('admins/:id')
  @Roles()
  async updateAdmin(@CurrentAdmin() a: AdminContext, @Param('id') id: string, @Body() dto: UpdateAdminDto) {
    if (id === a.adminId && (dto.active === false || (dto.role && dto.role !== 'super_admin'))) {
      throw new BadRequestException('Vous ne pouvez pas vous retirer vos propres droits.');
    }
    const patch: Partial<typeof admins.$inferInsert> = {};
    if (dto.role) patch.role = dto.role;
    if (dto.active !== undefined) patch.active = dto.active;
    if (dto.resetTotp) patch.totpSecretEncrypted = null;
    const [row] = await this.db
      .update(admins)
      .set(patch)
      .where(eq(admins.id, id))
      .returning({ id: admins.id, email: admins.email, role: admins.role, active: admins.active });
    if (!row) throw new NotFoundException();
    await this.audit.log(a.adminId, 'admin.update', { type: 'admin', id }, { ...dto });
    return row;
  }

  @Get('audit-log')
  @Roles('admin')
  async auditLog(@Query() q: AuditQuery) {
    const page = q.page ?? 1;
    const items = await this.db
      .select({
        id: adminAuditLog.id,
        adminEmail: admins.email,
        action: adminAuditLog.action,
        targetType: adminAuditLog.targetType,
        targetId: adminAuditLog.targetId,
        metadata: adminAuditLog.metadata,
        createdAt: adminAuditLog.createdAt,
      })
      .from(adminAuditLog)
      .leftJoin(admins, eq(admins.id, adminAuditLog.adminId))
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(100)
      .offset((page - 1) * 100);
    return { items, page };
  }

  private async insertOrConflict<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictException('Cet élément existe déjà.');
      throw e;
    }
  }
}
