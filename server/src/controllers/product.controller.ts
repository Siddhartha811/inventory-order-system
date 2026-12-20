import { Request, Response } from "express";
import * as productService from "../services/product.service";
import { ListProductsQuery } from "../schemas/product.schemas";
import { sendSuccess } from "../utils/response";
import { getActor } from "../utils/actor";

export async function create(req: Request, res: Response) {
  sendSuccess(res, await productService.createProduct(req.body, getActor(req)), 201);
}

export async function list(_req: Request, res: Response) {
  const { items, meta } = await productService.listProducts(res.locals.query as ListProductsQuery);
  sendSuccess(res, items, 200, meta);
}

export async function getOne(req: Request, res: Response) {
  sendSuccess(res, await productService.getProduct(req.params.id as string));
}

export async function update(req: Request, res: Response) {
  sendSuccess(res, await productService.updateProduct(req.params.id as string, req.body, getActor(req)));
}

export async function archive(req: Request, res: Response) {
  sendSuccess(res, await productService.archiveProduct(req.params.id as string, getActor(req)));
}