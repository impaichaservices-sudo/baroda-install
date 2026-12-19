import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Put, UseGuards } from '@nestjs/common';
import { AuthContext, AuthGuard, CurrentAuth } from '../auth/auth.guard';
import {
  RegisterPushDto,
  SetConnectionTypesDto,
  SetInterestsDto,
  UpdatePrivacyDto,
  UpdateProfileDto,
} from './dto/profile.dto';
import { ProfilesService } from './profiles.service';

@Controller()
@UseGuards(AuthGuard)
export class ProfilesController {
  constructor(private readonly profiles: ProfilesService) {}

  @Get('me')
  me(@CurrentAuth() auth: AuthContext) {
    return this.profiles.getMe(auth.userId);
  }

  @Patch('me/profile')
  updateProfile(@CurrentAuth() auth: AuthContext, @Body() dto: UpdateProfileDto) {
    return this.profiles.updateProfile(auth.userId, dto);
  }

  @Patch('me/privacy')
  updatePrivacy(@CurrentAuth() auth: AuthContext, @Body() dto: UpdatePrivacyDto) {
    return this.profiles.updatePrivacy(auth.userId, dto);
  }

  @Put('me/interests')
  setInterests(@CurrentAuth() auth: AuthContext, @Body() dto: SetInterestsDto) {
    return this.profiles.setInterests(auth.userId, dto.interestIds);
  }

  @Put('me/connection-types')
  setConnectionTypes(@CurrentAuth() auth: AuthContext, @Body() dto: SetConnectionTypesDto) {
    return this.profiles.setConnectionTypes(auth.userId, dto.typeIds);
  }

  @Put('me/devices')
  @HttpCode(204)
  async registerPush(@CurrentAuth() auth: AuthContext, @Body() dto: RegisterPushDto) {
    await this.profiles.registerPush(auth.deviceId, dto);
  }

  @Delete('me')
  @HttpCode(204)
  async deleteMe(@CurrentAuth() auth: AuthContext) {
    await this.profiles.deleteAccount(auth.userId);
  }

  @Get('profiles/:id')
  publicProfile(@CurrentAuth() auth: AuthContext, @Param('id', ParseUUIDPipe) id: string) {
    return this.profiles.getPublicProfile(auth.userId, id);
  }
}
