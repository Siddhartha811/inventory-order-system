import crypto from "crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env";
import { Role } from "../constants";

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

export function signAccessToken(userId: string, role: Role): string {
  return jwt.sign({ role }, env.JWT_ACCESS_SECRET, {
    subject: userId,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    algorithm: "HS256",
  });
}

export function verifyAccessToken(token: string): { sub: string; role: Role } {
  const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ["HS256"] });
  if (typeof decoded === "string" || !decoded.sub || !decoded.role) {
    throw new Error("Malformed token");
  }
  return { sub: decoded.sub, role: decoded.role as Role };
}

export function hashToken(raw: string): string {
  return crypto.createHash("sha256").update(raw).digest("hex");
}

export function generateRefreshToken() {
  const raw = crypto.randomBytes(48).toString("hex");
  return { raw, hash: hashToken(raw) };
}