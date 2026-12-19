import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { AVATAR_PRESETS, PROFILE_LANGUAGES } from '../../../database/seed-data';
import { PSEUDONYM_PATTERN } from '../../../common/content-rules';

export class UpdateProfileDto {
  @IsOptional()
  @IsString()
  @Matches(PSEUDONYM_PATTERN, {
    message: 'Pseudonyme : 3 à 20 caractères (lettres, chiffres, point, tiret bas).',
  })
  pseudonym?: string;

  @IsOptional()
  @IsIn(AVATAR_PRESETS)
  avatarPreset?: string;

  /** Présentation courte et facultative ; chaîne vide = suppression. */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  bio?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ArrayUnique()
  @IsIn(Object.keys(PROFILE_LANGUAGES), { each: true })
  languages?: string[];

  /** Disponibilité indicative, par ex. « En soirée, après 19 h ». */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  availabilityNote?: string;
}

export class UpdatePrivacyDto {
  @IsOptional() @IsBoolean() discoverable?: boolean;
  @IsOptional() @IsBoolean() showAvailability?: boolean;
  @IsOptional() @IsBoolean() useLocation?: boolean;
  @IsOptional() @IsBoolean() acceptVideo?: boolean;
  @IsOptional() @IsBoolean() photoAfterMatch?: boolean;

  /** Zone approximative choisie par l'utilisateur (ex. « Bamako »), jamais une position GPS. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  regionLabel?: string;
}

export class SetInterestsDto {
  @IsArray()
  @ArrayMinSize(3, { message: "Choisissez au moins 3 centres d'intérêt." })
  @ArrayMaxSize(30)
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  interestIds: number[];
}

export class SetConnectionTypesDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Choisissez au moins un type de connexion.' })
  @ArrayMaxSize(9)
  @ArrayUnique()
  @Type(() => Number)
  @IsInt({ each: true })
  typeIds: number[];
}

export class RegisterPushDto {
  @IsOptional() @IsString() @MaxLength(4096) pushToken?: string;
  @IsOptional() @IsString() @MaxLength(4096) voipToken?: string;
}
