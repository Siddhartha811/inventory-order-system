import { ClientSession, Types } from "mongoose";
import { Role } from "../constants";
import { AuditLog } from "../models/AuditLog";

export interface Actor {
  id: string;
  role: Role;
  ip?: string;
  requestId?: string;
}

interface AuditInput {
  session: ClientSession;
  actor: Actor;
  action: string;
  entityType: string;
  entityId: Types.ObjectId | string;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export async function recordAudit(input: AuditInput) {
  const before = input.before ?? null;
  const after = input.after ?? null;

  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  const changedFields = [...keys].filter(
    (k) => JSON.stringify(before?.[k]) !== JSON.stringify(after?.[k])
  );

  // An update that changed nothing is not worth a log row
  if (before && after && changedFields.length === 0) return;

  await AuditLog.create(
    [
      {
        actorId: input.actor.id,
        actorRole: input.actor.role,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        before,
        after,
        changedFields,
        requestId: input.actor.requestId,
        ip: input.actor.ip,
      },
    ],
    { session: input.session }
  );
}