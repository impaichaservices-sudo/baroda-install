import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { APP_CONFIG, AppConfig } from '../config/configuration';

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

/** Alphabet sans caractères ambigus (pas de 0/O, 1/I/L) pour un code lisible à l'écran. */
const RECOVERY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

@Injectable()
export class CryptoService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  /** Empreinte HMAC du numéro (format E.164) : permet de retrouver un compte sans stocker le numéro en clair. */
  phoneHash(e164: string): string {
    return createHmac('sha256', this.config.phoneHashKey).update(e164).digest('hex');
  }

  /** Empreinte de l'identifiant d'installation de l'app. */
  installationHash(installationId: string): string {
    return createHmac('sha256', this.config.phoneHashKey).update(`install:${installationId}`).digest('hex');
  }

  /** Chiffrement AES-256-GCM : format « v1.iv.tag.texte » en base64url. */
  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.config.dataEncryptionKey, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', iv.toString('base64url'), tag.toString('base64url'), data.toString('base64url')].join('.');
  }

  decrypt(payload: string): string {
    const [version, iv, tag, data] = payload.split('.');
    if (version !== 'v1') throw new Error('Format chiffré inconnu');
    const decipher = createDecipheriv('aes-256-gcm', this.config.dataEncryptionKey, Buffer.from(iv, 'base64url'));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(data, 'base64url')), decipher.final()]).toString('utf8');
  }

  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  sha256(value: string): string {
    return createHash('sha256').update(value).digest('hex');
  }

  /** Code de récupération affiché une seule fois : 16 caractères, environ 79 bits d'aléa. */
  generateRecoveryCode(): string {
    const chars = Array.from({ length: 16 }, () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)]);
    return [0, 4, 8, 12].map((i) => chars.slice(i, i + 4).join('')).join('-');
  }

  normalizeRecoveryCode(code: string): string {
    return code.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  async hashSecret(secret: string): Promise<string> {
    const salt = randomBytes(16);
    const key = await scryptAsync(secret, salt, 32);
    return `scrypt.${salt.toString('base64url')}.${key.toString('base64url')}`;
  }

  async verifySecret(secret: string, stored: string): Promise<boolean> {
    const [algo, salt, key] = stored.split('.');
    if (algo !== 'scrypt' || !salt || !key) return false;
    const expected = Buffer.from(key, 'base64url');
    const actual = await scryptAsync(secret, Buffer.from(salt, 'base64url'), expected.length);
    return timingSafeEqual(actual, expected);
  }
}
