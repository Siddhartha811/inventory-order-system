import { Request, Response } from "express";
import * as orderService from "../services/order.service";
import { ListOrdersQuery } from "../schemas/order.schemas";
import { AppError } from "../utils/AppError";
import { sendSuccess } from "../utils/response";
import { getActor } from "../utils/actor";

const KEY_PATTERN = /^[A-Za-z0-9._-]{8,128}$/;

export async function create(req: Request, res: Response) {
  const key = req.header("Idempotency-Key")?.trim();
  if (!key || !KEY_PATTERN.test(key)) {
    throw new AppError(
      400,
      "IDEMPOTENCY_KEY_REQUIRED",
      "Idempotency-Key header is required (8-128 characters: letters, digits, . _ -)"
    );
  }

  const result = await orderService.createOrder(req.body, key, getActor(req));
  if (result.replay) res.setHeader("Idempotent-Replay", "true");
  sendSuccess(res, result.body, result.status);
}

export async function list(_req: Request, res: Response) {
  const { items, meta } = await orderService.listOrders(res.locals.query as ListOrdersQuery);
  sendSuccess(res, items, 200, meta);
}

export async function getOne(req: Request, res: Response) {
  sendSuccess(res, await orderService.getOrder(req.params.id as string));
}