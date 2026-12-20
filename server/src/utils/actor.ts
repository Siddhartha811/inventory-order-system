import { Request } from "express";
import { Actor } from "../services/audit.service";

export const getActor = (req: Request): Actor => ({
  id: req.user!.id,
  role: req.user!.role,
  ip: req.ip,
  requestId: req.requestId,
});