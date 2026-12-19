import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { CryptoService } from '../../common/crypto.service';
import { APP_CONFIG, AppConfig } from '../../config/configuration';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';

@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        secret: config.jwtAccessSecret,
        signOptions: { algorithm: 'HS256', issuer: 'baroda-api' },
        verifyOptions: { algorithms: ['HS256'], issuer: 'baroda-api' },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, CryptoService],
  exports: [AuthGuard, JwtModule, CryptoService],
})
export class AuthModule {}
