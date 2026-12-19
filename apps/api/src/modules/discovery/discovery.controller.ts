import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { PROFILE_LANGUAGES } from '../../database/seed-data';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';
import { DiscoveryService } from './discovery.service';

export class DiscoverQuery {
  @IsOptional() @Type(() => Number) @IsInt() type?: number;
  @IsOptional() @Type(() => Number) @IsInt() interest?: number;
  @IsOptional() @IsIn(Object.keys(PROFILE_LANGUAGES)) language?: string;
  @IsOptional() @Transform(({ value }) => value === 'true' || value === true) @IsBoolean() available?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(20) limit?: number;
}

@Controller('discover')
@UseGuards(AuthGuard)
export class DiscoveryController {
  constructor(private readonly discovery: DiscoveryService) {}

  @Get()
  discover(@CurrentAuth() auth: AuthContext, @Query() q: DiscoverQuery) {
    return this.discovery.discover(auth.userId, {
      typeId: q.type,
      interestId: q.interest,
      language: q.language,
      availableOnly: q.available,
      limit: q.limit,
    });
  }

  @Post(':id/pass')
  @HttpCode(204)
  async pass(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    await this.discovery.pass(auth.userId, id);
  }

  /** Cœur. Répond { mutual: true, contact } si la connexion mutuelle est créée, sinon { mutual: false }. */
  @Post(':id/like')
  @HttpCode(200)
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  like(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.discovery.like(auth.userId, id);
  }
}
