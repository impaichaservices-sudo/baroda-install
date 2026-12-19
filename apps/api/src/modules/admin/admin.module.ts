import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AdminAuthController, AdminAuthService } from './admin-auth.controller';
import { AdminConfigController } from './admin-config.controller';
import { AdminSystemController } from './admin-system.controller';
import { AdminUsersController } from './admin-users.controller';
import { AdminGuard } from './admin.guard';
import { AuditService } from './audit.service';

/** Administration (section 13) : panneau Web réservé à l'équipe BARODA, double authentification obligatoire. */
@Module({
  imports: [AuthModule],
  controllers: [AdminAuthController, AdminUsersController, AdminConfigController, AdminSystemController],
  providers: [AdminAuthService, AdminGuard, AuditService],
})
export class AdminModule {}
