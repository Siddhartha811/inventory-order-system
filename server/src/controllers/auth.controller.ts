import { Request, Response } from "express";
import { env } from "../config/env";
import { AppError } from "../utils/AppError";
import { sendSuccess } from "../utils/response";
import { getActor } from "../utils/actor";
import {
  registerUser,
  loginUser,
  rotateRefreshToken,
  revokeRefreshToken,
  getProfile,
  changePassword as changePasswordFor,
} from "../services/auth.service";

const COOKIE = "refreshToken";

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.NODE_ENV === "production",
  sameSite: "strict" as const,
  path: "/api/v1/auth",
  maxAge: env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
});

export async function register(req: Request, res: Response) {
  const user = await registerUser(req.body, getActor(req));
  sendSuccess(res, user, 201);
}

export async function login(req: Request, res: Response) {
  const { user, accessToken, refreshToken } = await loginUser(req.body.email, req.body.password);
  res.cookie(COOKIE, refreshToken, cookieOptions());
  sendSuccess(res, { accessToken, user });
}

export async function refresh(req: Request, res: Response) {
  const raw = req.cookies?.[COOKIE];
  if (!raw) throw new AppError(401, "INVALID_REFRESH_TOKEN", "Missing refresh token");
  const { accessToken, refreshToken } = await rotateRefreshToken(raw);
  res.cookie(COOKIE, refreshToken, cookieOptions());
  sendSuccess(res, { accessToken });
}

export async function logout(req: Request, res: Response) {
  const raw = req.cookies?.[COOKIE];
  if (raw) await revokeRefreshToken(raw);
  res.clearCookie(COOKIE, { path: "/api/v1/auth" });
  sendSuccess(res, { loggedOut: true });
}

export async function me(req: Request, res: Response) {
  sendSuccess(res, await getProfile(req.user!.id));
}

export async function changePassword(req: Request, res: Response) {
  const { accessToken, refreshToken } = await changePasswordFor(
    req.user!.id,
    req.body.currentPassword,
    req.body.newPassword,
    getActor(req)
  );
  res.cookie(COOKIE, refreshToken, cookieOptions());
  sendSuccess(res, { accessToken });
}