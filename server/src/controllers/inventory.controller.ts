import { Request, Response } from "express";
import * as inventoryService from "../services/inventory.service";
import { ListMovementsQuery } from "../schemas/inventory.schemas";
import { sendSuccess } from "../utils/response";
import { getActor } from "../utils/actor";

export async function adjust(req: Request, res: Response) {
  const result = await inventoryService.adjustStock(req.params.id as string, req.body, getActor(req));
  sendSuccess(res, result, 201);
}

export async function movements(req: Request, res: Response) {
  const { items, meta } = await inventoryService.listMovements(
    req.params.id as string,
    res.locals.query as ListMovementsQuery
  );
  sendSuccess(res, items, 200, meta);
}