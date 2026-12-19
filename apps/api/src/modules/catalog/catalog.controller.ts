import { Controller, Get, Inject, Param, ParseEnumPipe } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';
import { appVersions, connectionTypes, countries, interestCategories, interests } from '../../database/schema';
import { AVATAR_PRESETS, PROFILE_LANGUAGES } from '../../database/seed-data';

/** Données publiques nécessaires avant même l'inscription (écrans d'accueil et de profil). */
@Controller()
export class CatalogController {
  constructor(@Inject(DB) private readonly db: Database) {}

  @Get('countries')
  countries() {
    return this.db
      .select({ code: countries.code, dialCode: countries.dialCode, name: countries.name, nationalNumberLength: countries.nationalNumberLength })
      .from(countries)
      .where(eq(countries.enabled, true));
  }

  @Get('interests')
  async interests() {
    const [cats, items] = await Promise.all([
      this.db.select().from(interestCategories).where(eq(interestCategories.active, true)).orderBy(asc(interestCategories.sort)),
      this.db.select().from(interests).where(eq(interests.active, true)).orderBy(asc(interests.sort)),
    ]);
    return cats.map((c) => ({
      id: c.id,
      name: c.name,
      interests: items.filter((i) => i.categoryId === c.id).map((i) => ({ id: i.id, name: i.name })),
    }));
  }

  @Get('connection-types')
  connectionTypes() {
    return this.db
      .select({ id: connectionTypes.id, slug: connectionTypes.slug, name: connectionTypes.name })
      .from(connectionTypes)
      .where(eq(connectionTypes.active, true))
      .orderBy(asc(connectionTypes.sort));
  }

  @Get('profile-options')
  profileOptions() {
    return {
      languages: Object.entries(PROFILE_LANGUAGES).map(([code, name]) => ({ code, name })),
      avatarPresets: AVATAR_PRESETS,
    };
  }

  @Get('app/version/:platform')
  async version(@Param('platform', new ParseEnumPipe(['android', 'ios'])) platform: 'android' | 'ios') {
    const [row] = await this.db.select().from(appVersions).where(eq(appVersions.platform, platform));
    return { minVersion: row?.minVersion ?? '0.0.0', latestVersion: row?.latestVersion ?? '0.0.0' };
  }
}
