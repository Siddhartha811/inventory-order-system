import { Response } from "express";

export function sendSuccess<T>(res: Response, data: T, status = 200, meta?: object) {
  res.status(status).json({ success: true, data, ...(meta ? { meta } : {}) });
}