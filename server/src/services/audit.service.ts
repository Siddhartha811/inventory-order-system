import { ClientSession, Types } from "mongoose";
import { Role } from "../constants";
import { AuditLog } from "../models/AuditLog";
import { ListAuditLogsQuery } from "../schemas/audit.schemas";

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

export async function listAuditLogs(q: ListAuditLogsQuery) {
  const filter: Record<string, unknown> = {};
  if (q.entityType) filter.entityType = q.entityType;
  if (q.entityId) filter.entityId = q.entityId;
  if (q.actorId) filter.actorId = q.actorId;
  if (q.from || q.to) {
    filter.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  }

  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    AuditLog.countDocuments(filter),
  ]);

  return {
    items: items.map((d) => ({
      id: d._id.toString(),
      actorId: d.actorId.toString(),
      actorRole: d.actorRole,
      action: d.action,
      entityType: d.entityType,
      entityId: d.entityId.toString(),
      before: d.before,
      after: d.after,
      changedFields: d.changedFields,
      requestId: d.requestId,
      createdAt: d.get("createdAt") as Date,
    })),
    meta: { page: q.page, limit: q.limit, total },
  };
}