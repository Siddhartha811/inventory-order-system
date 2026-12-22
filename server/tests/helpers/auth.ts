import bcrypt from "bcryptjs";
import request from "supertest";
import app from "../../src/app";
import { User } from "../../src/models/User";
import type { Role } from "../../src/constants";

export const PASSWORD = "Passw0rd!test";
const HASH = bcrypt.hashSync(PASSWORD, 4); // low cost: tests should be fast

export async function createUser(
  role: Role = "staff",
  overrides: { name?: string; email?: string; isActive?: boolean } = {}
) {
  const n = Math.random().toString(36).slice(2, 8);
  return User.create({
    name: overrides.name ?? `Test ${role}`,
    email: overrides.email ?? `${role}-${n}@test.dev`,
    passwordHash: HASH,
    role,
    isActive: overrides.isActive ?? true,
  });
}

export async function loginAs(role: Role = "staff") {
  const user = await createUser(role);
  const res = await request(app)
    .post("/api/v1/auth/login")
    .send({ email: user.email, password: PASSWORD });

  return {
    user,
    token: res.body.data.accessToken as string,
    cookies: res.headers["set-cookie"] as unknown as string[],
  };
}
// Extracts just "refreshToken=<value>" from a Set-Cookie header list
export const refreshCookie = (setCookie: string[]) =>
  setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith("refreshToken=")) ?? "";
export const loginRaw = (email: string, password: string = PASSWORD) =>
  request(app).post("/api/v1/auth/login").send({ email, password });

export const refreshWith = (cookie: string) =>
  request(app).post("/api/v1/auth/refresh").set("Cookie", cookie);

export const cookiesOf = (res: { headers: Record<string, unknown> }) =>
  res.headers["set-cookie"] as unknown as string[];