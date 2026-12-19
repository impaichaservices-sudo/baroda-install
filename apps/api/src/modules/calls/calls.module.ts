import { Body, Controller, Global, HttpCode, Module, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsIn, IsUUID } from 'class-validator';
import { AuthModule } from '../auth/auth.module';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';
import { RealtimeGateway, RealtimeService } from '../realtime/realtime.gateway';
import { CallPolicyService } from './call-policy.service';
import { CallsService } from './calls.service';
import { LivekitService } from './livekit.service';

export class StartCallDto {
  @IsUUID() calleeId: string;
  @IsIn(['audio', 'video']) kind: 'audio' | 'video';
}

@Controller('calls')
@UseGuards(AuthGuard)
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  /** Lance un appel vers un contact mutuel. Répond avec le jeton LiveKit de l'appelant. */
  @Post()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  start(@CurrentAuth() auth: AuthContext, @Body() dto: StartCallDto) {
    return this.calls.start(auth.userId, dto.calleeId, dto.kind);
  }

  @Post(':id/accept')
  @HttpCode(200)
  accept(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.calls.accept(auth.userId, id);
  }

  @Post(':id/decline')
  @HttpCode(204)
  async decline(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.calls.decline(auth.userId, id);
  }

  @Post(':id/end')
  @HttpCode(204)
  async end(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.calls.end(auth.userId, id);
  }

  @Post(':id/switch-audio')
  @HttpCode(204)
  async switchAudio(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.calls.switchToAudio(auth.userId, id);
  }
}

/** Appels et temps réel : disponibles partout (découverte, contacts, sécurité, administration). */
@Global()
@Module({
  imports: [AuthModule],
  controllers: [CallsController],
  providers: [RealtimeGateway, RealtimeService, LivekitService, CallPolicyService, CallsService],
  exports: [RealtimeService, CallsService, CallPolicyService],
})
export class CallsModule {}
