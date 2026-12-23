import { Request, Response } from "express";
import { getStockReconciliation } from "../services/reconciliation.service";
import { ReconciliationQuery } from "../schemas/reconciliation.schemas";
import { sendSuccess } from "../utils/response";

export async function stockReconciliation(_req: Request, res: Response) {
  sendSuccess(res, await getStockReconciliation(res.locals.query as ReconciliationQuery));
}