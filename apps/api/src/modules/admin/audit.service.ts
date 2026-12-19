import { Inject, Injectable } from '@nestjs/common';
import { DB, Database } from '../../database/database.module';
import { adminAuditLog } from '../../database/schema';

/** Journal d'audit : chaque action d'un administrateur est tracée (qui, quoi, sur quoi, quand). */
@Injectable()
export class AuditService {
  constructor(@Inject(DB) private readonly db: Database) {}

  async log(
    adminId: string | null,
    action: string,
    target?: { type: string; id: string | number },
    metadata: Record<string, unknown> = {},
  ): Promise<void> {
    await this.db.insert(adminAuditLog).values({
      adminId,
      action,
      targetType: target?.type ?? null,
      targetId: target ? String(target.id) : null,
      metadata,
    });
  }
}
