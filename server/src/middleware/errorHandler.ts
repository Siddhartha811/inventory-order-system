import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";
import { env } from "../config/env";

export function notFound(req: Request, _res: Response, next: NextFunction) {
  next(new AppError(404, "NOT_FOUND", `Route not found: ${req.method} ${req.originalUrl}`));
}

function send(res: Response, status: number, code: string, message: string, details?: unknown) {
  res.status(status).json({
    success: false,
    error: { code, message, ...(details ? { details } : {}) },
  });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const details = err.issues.map((i) => ({ path: i.path.join("."), message: i.message }));
    return send(res, 400, "VALIDATION_ERROR", "Invalid request data", details);
  }

  if (err instanceof AppError) {
    return send(res, err.statusCode, err.code, err.message, err.details);
  }

  const e = err as { type?: string; code?: number };

  if (e?.type === "entity.parse.failed") {
    return send(res, 400, "INVALID_JSON", "Request body is not valid JSON");
  }

  if (e?.code === 11000) {
    return send(res, 409, "DUPLICATE_KEY", "A record with this unique value already exists");
  }

  console.error(err);
  const message = env.NODE_ENV === "production" ? "Something went wrong" : String((err as Error)?.message ?? err);
  return send(res, 500, "INTERNAL_ERROR", message);
}