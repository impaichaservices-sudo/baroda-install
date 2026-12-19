import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { and, eq } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';
import { devices, users } from '../../database/schema';

export interface AuthContext {
  userId: string;
  deviceId: string;
}

interface AccessPayload {
  sub: string;
  did: string;
  typ: 'access';
}

/** Vérifie le jeton d'accès, puis que le compte existe encore, qu'il est actif et que l'appareil est connu. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    @Inject(DB) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Connexion requise.');

    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(header.slice(7));
    } catch {
      throw new UnauthorizedException('Session expirée.');
    }
    if (payload.typ !== 'access') throw new UnauthorizedException('Session expirée.');

    const [row] = await this.db
      .select({ status: users.status })
      .from(users)
      .innerJoin(devices, and(eq(devices.userId, users.id), eq(devices.id, payload.did)))
      .where(eq(users.id, payload.sub));
    if (!row) throw new UnauthorizedException('Session expirée.');
    if (row.status !== 'active') throw new ForbiddenException('Ce compte est suspendu.');

    req.auth = { userId: payload.sub, deviceId: payload.did } satisfies AuthContext;
    return true;
  }
}

export const CurrentAuth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  return ctx.switchToHttp().getRequest().auth;
});
