import { api } from "./client";
import type { ApiSuccess, PageMeta } from "../types/api";
import type { AuditLog } from "../types/audit";

export interface ListAuditParams {
  page: number;
  limit: number;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
}

export async function listAuditLogs(params: ListAuditParams) {
  const { data } = await api.get<ApiSuccess<AuditLog[]>>("/audit-logs", { params });
  return { items: data.data, meta: data.meta as PageMeta };
}