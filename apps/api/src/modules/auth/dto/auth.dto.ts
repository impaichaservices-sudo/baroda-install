import { Equals, IsIn, IsString, IsUUID, Length, Matches, MaxLength } from 'class-validator';

const PLATFORMS = ['android', 'ios'] as const;

export class RegisterDto {
  @IsString()
  @Length(2, 2)
  countryCode: string;

  @IsString()
  @MaxLength(20)
  phoneNumber: string;

  /** Case « J'ai 18 ans ou plus » : obligatoire, aucune date de naissance demandée. */
  @Equals(true, { message: 'Vous devez confirmer avoir 18 ans ou plus pour utiliser BARODA.' })
  adultDeclaration: boolean;

  /** Identifiant aléatoire généré par l'app à l'installation et gardé dans le coffre sécurisé du téléphone. */
  @IsUUID()
  installationId: string;

  @IsIn(PLATFORMS)
  platform: (typeof PLATFORMS)[number];
}

export class LoginDto {
  @IsString()
  @Length(2, 2)
  countryCode: string;

  @IsString()
  @MaxLength(20)
  phoneNumber: string;

  @IsUUID()
  installationId: string;
}

export class RecoverDto extends LoginDto {
  @IsString()
  @Matches(/^[A-Za-z0-9\- ]{16,24}$/, { message: 'Code de récupération invalide.' })
  recoveryCode: string;

  @IsIn(PLATFORMS)
  platform: (typeof PLATFORMS)[number];
}

export class RefreshDto {
  @IsString()
  @Length(20, 200)
  refreshToken: string;
}
