import {
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { eq } from 'drizzle-orm';
import { DB, Database } from '../../database/database.module';
import { adminRole, admins } from '../../database/schema';

export type AdminRole = (typeof adminRole.enumValues)[number];

export interface AdminContext {
  adminId: string;
  role: AdminRole;
  email: string;
}

const ROLES_KEY = 'baroda_admin_roles';
/** Rôles autorisés sur une route. Le Super Admin passe partout. */
export const Roles = (...roles: AdminRole[]) => SetMetadata(ROLES_KEY, roles);

/**
 * Permissions (section 13 du cahier des charges) :
 *  - Super Admin : tout, dont l'équipe, les réglages, les pays, les formules.
 *  - Administrateur : utilisateurs (dont suppression), signalements, catalogue, versions, statistiques, audit.
 *  - Modérateur : signalements, suspension et réactivation, statistiques.
 *  - Support : consultation des utilisateurs et des signalements, statistiques.
 * Aucun rôle n'a accès au contenu des appels : il n'existe nulle part.
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
    @Inject(DB) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const header: string | undefined = req.headers['authorization'];
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Connexion administrateur requise.');
    let payload: { sub: string; typ: string };
    try {
      payload = await this.jwt.verifyAsync(header.slice(7), { audience: 'baroda-admin' });
    } catch {
      throw new UnauthorizedException('Session administrateur expirée.');
    }
    if (payload.typ !== 'admin') throw new UnauthorizedException('Session administrateur expirée.');
    const [admin] = await this.db.select().from(admins).where(eq(admins.id, payload.sub));
    if (!admin || !admin.active || !admin.totpSecretEncrypted) {
      throw new UnauthorizedException('Session administrateur expirée.');
    }
    const allowed = this.reflector.getAllAndOverride<AdminRole[] | undefined>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowed && admin.role !== 'super_admin' && !allowed.includes(admin.role)) {
      throw new ForbiddenException('Votre rôle ne permet pas cette action.');
    }
    req.admin = { adminId: admin.id, role: admin.role, email: admin.email } satisfies AdminContext;
    return true;
  }
}

export const CurrentAdmin = createParamDecorator((_: unknown, ctx: ExecutionContext): AdminContext => {
  return ctx.switchToHttp().getRequest().admin;
});
