import { Request, Response } from "express";
import * as userService from "../services/user.service";
import { ListUsersQuery } from "../schemas/user.schemas";
import { sendSuccess } from "../utils/response";
import { getActor } from "../utils/actor";

export async function list(_req: Request, res: Response) {
  const { items, meta } = await userService.listUsers(res.locals.query as ListUsersQuery);
  sendSuccess(res, items, 200, meta);
}

export async function update(req: Request, res: Response) {
  sendSuccess(res, await userService.updateUser(req.params.id as string, req.body, getActor(req)));
}