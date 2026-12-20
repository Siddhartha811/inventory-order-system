import { Request, Response } from "express";
import { listAuditLogs } from "../services/audit.service";
import { ListAuditLogsQuery } from "../schemas/audit.schemas";
import { sendSuccess } from "../utils/response";

export async function list(_req: Request, res: Response) {
  const { items, meta } = await listAuditLogs(res.locals.query as ListAuditLogsQuery);
  sendSuccess(res, items, 200, meta);
}