import { Request, Response } from "express";
import * as reportService from "../services/report.service";
import { RangeQuery, SalesSummaryQuery, TopProductsQuery } from "../schemas/report.schemas";
import { sendSuccess } from "../utils/response";

export async function salesSummary(_req: Request, res: Response) {
  sendSuccess(res, await reportService.salesSummary(res.locals.query as SalesSummaryQuery));
}

export async function topProducts(_req: Request, res: Response) {
  sendSuccess(res, await reportService.topProducts(res.locals.query as TopProductsQuery));
}

export async function ordersByStatus(_req: Request, res: Response) {
  sendSuccess(res, await reportService.ordersByStatus(res.locals.query as RangeQuery));
}

export async function lowStock(_req: Request, res: Response) {
  sendSuccess(res, await reportService.lowStock());
}

export async function inventoryValuation(_req: Request, res: Response) {
  sendSuccess(res, await reportService.inventoryValuation());
}