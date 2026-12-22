import type { NextFunction, Request, Response } from "express";
import { rateLimit } from "express-rate-limit";
import { AppError } from "../utils/AppError";

// Limits are read from the environment on every request, so tests can change them
const liveLimit = (name: string, fallback: number) => () => Number(process.env[name] ?? fallback);

const tooMany = (_req: Request, _res: Response, next: NextFunction) =>
  next(new AppError(429, "RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again."));

const common = { standardHeaders: "draft-7" as const, legacyHeaders: false, handler: tooMany };
const FIFTEEN_MIN = 15 * 60_000;

// Whole API, per IP
export const apiLimiter = rateLimit({ ...common, windowMs: 60_000, limit: liveLimit("API_RATE_LIMIT", 600) });

// Failed logins per IP (successful logins are not counted)
export const loginIpLimiter = rateLimit({
  ...common,
  windowMs: FIFTEEN_MIN,
  limit: liveLimit("LOGIN_IP_FAILURE_LIMIT", 20),
  skipSuccessfulRequests: true,
});

// Failed logins per account, whichever IP they come from
export const loginAccountLimiter = rateLimit({
  ...common,
  windowMs: FIFTEEN_MIN,
  limit: liveLimit("LOGIN_ACCOUNT_FAILURE_LIMIT", 10),
  skipSuccessfulRequests: true,
  skip: (req) => typeof req.body?.email !== "string",
  keyGenerator: (req) => String(req.body.email).trim().toLowerCase(),
});

// Wrong "current password" guesses per logged-in user
export const passwordLimiter = rateLimit({
  ...common,
  windowMs: FIFTEEN_MIN,
  limit: liveLimit("PASSWORD_FAILURE_LIMIT", 5),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => req.user?.id ?? "anonymous",
});