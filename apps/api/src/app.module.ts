import { DynamicModule, Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { APP_CONFIG, AppConfig } from './config/configuration';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './modules/auth/auth.module';
import { CatalogController } from './modules/catalog/catalog.controller';
import { ProfilesController } from './modules/profiles/profiles.controller';
import { ProfilesService } from './modules/profiles/profiles.service';
import { ContactsController, ContactsService } from './modules/contacts/contacts.service';
import { DiscoveryController } from './modules/discovery/discovery.controller';
import { DiscoveryService } from './modules/discovery/discovery.service';
import { PurgeService } from './modules/maintenance/purge.service';
import { NotificationsController, NotificationsService } from './modules/notifications/notifications.service';
import { StatsModule } from './modules/stats/stats.service';
import { RedisModule } from './redis/redis.module';
import { SettingsModule } from './common/settings.service';
import { IntegrationsModule } from './common/integrations.service';
import { AdminModule } from './modules/admin/admin.module';
import { CallsModule } from './modules/calls/calls.module';
import { PushModule } from './modules/push/push.service';
import { SafetyController, SafetyService } from './modules/safety/safety.service';

@Global()
@Module({})
class ConfigModule {
  static forRoot(config: AppConfig): DynamicModule {
    return { module: ConfigModule, providers: [{ provide: APP_CONFIG, useValue: config }], exports: [APP_CONFIG] };
  }
}

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ConfigModule.forRoot(config),
        DatabaseModule,
        RedisModule,
        StatsModule,
        SettingsModule,
        IntegrationsModule,
        PushModule,
        // Limite générale : 120 requêtes par minute et par adresse IP.
        ThrottlerModule.forRoot([{ name: 'default', ttl: 60_000, limit: 120 }]),
        AuthModule,
        AdminModule,
        CallsModule,
      ],
      controllers: [CatalogController, ProfilesController, DiscoveryController, ContactsController, NotificationsController, SafetyController],
      providers: [
        ProfilesService,
        DiscoveryService,
        ContactsService,
        NotificationsService,
        PurgeService,
        SafetyService,
        { provide: APP_GUARD, useClass: ThrottlerGuard },
      ],
    };
  }
}
