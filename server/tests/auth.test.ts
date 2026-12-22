import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import jwt from "jsonwebtoken";
import request from "supertest";
import app from "../src/app";
import { RefreshToken } from "../src/models/RefreshToken";
import { User } from "../src/models/User";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { PASSWORD, createUser, loginAs, refreshCookie } from "./helpers/auth";

const API = "/api/v1";
const secret = () => process.env.JWT_ACCESS_SECRET as string;

beforeAll(setupDb);
beforeEach(clearDb);
afterAll(teardownDb);

const login = (email: string, password: string = PASSWORD) =>
  request(app).post(`${API}/auth/login`).send({ email, password });

const refresh = (cookie: string) => request(app).post(`${API}/auth/refresh`).set("Cookie", cookie);

const setCookies = (res: { headers: Record<string, unknown> }) =>
  res.headers["set-cookie"] as unknown as string[];

describe("POST /auth/login", () => {
  it("signs in with valid credentials and sets a hardened refresh cookie", async () => {
    const user = await createUser("manager");
    const res = await login(user.email);

    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe("string");
    expect(res.body.data.user).toEqual({ id: user.id, name: user.name, email: user.email, role: "manager" });
    expect(JSON.stringify(res.body)).not.toContain("passwordHash");

    const cookie = setCookies(res).join(";");
    expect(cookie).toContain("refreshToken=");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Path=/api/v1/auth");
    expect(cookie).toContain("SameSite=Strict");
  });

  it("gives the same answer for a wrong password and an unknown email", async () => {
    const user = await createUser("staff");
    const wrong = await login(user.email, "not-the-password");
    const unknown = await login("nobody@test.dev");

    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(unknown.body).toEqual(wrong.body);
  });

  it("refuses deactivated users", async () => {
    const user = await createUser("staff", { isActive: false });
    const res = await login(user.email);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
  });

  it("treats the email case-insensitively", async () => {
    const user = await createUser("staff");
    const res = await login(user.email.toUpperCase());
    expect(res.status).toBe(200);
  });

  it("validates the request body", async () => {
    const res = await request(app).post(`${API}/auth/login`).send({ email: "a@b.dev" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.some((d: { path: string }) => d.path === "password")).toBe(true);
  });
});

describe("access tokens", () => {
  it("accepts a valid token", async () => {
    const { user, token } = await loginAs("staff");
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(user.email);
  });

  it("rejects a missing token", async () => {
    const res = await request(app).get(`${API}/auth/me`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects a malformed token", async () => {
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", "Bearer not-a-jwt");
    expect(res.status).toBe(401);
  });

  it("rejects an expired token", async () => {
    const user = await createUser("admin");
    const expired = jwt.sign({ role: "admin" }, secret(), { subject: user.id, expiresIn: -10 });
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", `Bearer ${expired}`);
    expect(res.status).toBe(401);
  });

  it("rejects a token signed with the wrong secret", async () => {
    const user = await createUser("admin");
    const forged = jwt.sign({ role: "admin" }, "a-completely-different-secret-value-123", { subject: user.id });
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", `Bearer ${forged}`);
    expect(res.status).toBe(401);
  });

  it("rejects an unsigned token (alg none)", async () => {
    const user = await createUser("admin");
    const unsigned = jwt.sign({ role: "admin" }, "", { subject: user.id, algorithm: "none" });
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", `Bearer ${unsigned}`);
    expect(res.status).toBe(401);
  });

  it("stops serving a user who was deactivated after logging in", async () => {
    const { user, token } = await loginAs("staff");
    await User.updateOne({ _id: user._id }, { isActive: false });
    const res = await request(app).get(`${API}/auth/me`).set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(401);
  });
});

describe("POST /auth/refresh", () => {
  it("rotates: issues a new access token and a different refresh token", async () => {
    const user = await createUser("staff");
    const first = refreshCookie(setCookies(await login(user.email)));

    const res = await refresh(first);
    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe("string");
    const second = refreshCookie(setCookies(res));
    expect(second).not.toBe("");
    expect(second).not.toBe(first);
  });

  it("detects reuse of a rotated token and revokes every session", async () => {
    const user = await createUser("staff");
    const first = refreshCookie(setCookies(await login(user.email)));
        const second = refreshCookie(setCookies(await refresh(first)));
    await RefreshToken.updateMany({ userId: user._id }, { rotatedAt: new Date(Date.now() - 60_000) });

    const replay = await refresh(first);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("REFRESH_TOKEN_REUSED");

    // the legitimate newest token is now dead too
    expect((await refresh(second)).status).toBe(401);
    expect(await RefreshToken.countDocuments({ userId: user._id, revokedAt: { $exists: false } })).toBe(0);
  });

  it("rejects a missing cookie", async () => {
    const res = await request(app).post(`${API}/auth/refresh`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("rejects a forged token", async () => {
    const res = await refresh("refreshToken=" + "a".repeat(96));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("rejects an expired token", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));
    await RefreshToken.updateMany({ userId: user._id }, { expiresAt: new Date(Date.now() - 1000) });
    expect((await refresh(cookie)).status).toBe(401);
  });

  it("stores only a hash, never the raw token", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));
    const raw = cookie.split("=")[1];

    expect(await RefreshToken.countDocuments({ userId: user._id })).toBe(1);
    expect(await RefreshToken.findOne({ tokenHash: raw })).toBeNull();
  });

  it("refuses to refresh a deactivated user", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));
    await User.updateOne({ _id: user._id }, { isActive: false });
    expect((await refresh(cookie)).status).toBe(401);
  });

  it("picks up a changed role at the next refresh", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));
    await User.updateOne({ _id: user._id }, { role: "manager" });

    const res = await refresh(cookie);
    const payload = jwt.decode(res.body.data.accessToken) as { role: string };
    expect(payload.role).toBe("manager");
  });

  it("lets only one of two simultaneous refreshes win", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));

    const [a, b] = await Promise.all([refresh(cookie), refresh(cookie)]);
        expect([a.status, b.status].sort()).toEqual([200, 409]);
    // the loser did not sign anyone out: the winner's new cookie still works
    const winner = a.status === 200 ? a : b;
    expect((await refresh(refreshCookie(setCookies(winner)))).status).toBe(200);
  });
});

describe("POST /auth/logout", () => {
  it("revokes the refresh token and clears the cookie", async () => {
    const user = await createUser("staff");
    const cookie = refreshCookie(setCookies(await login(user.email)));

    const res = await request(app).post(`${API}/auth/logout`).set("Cookie", cookie);
    expect(res.status).toBe(200);
    expect(setCookies(res).join(";")).toContain("refreshToken=;");
    expect((await refresh(cookie)).status).toBe(401);
  });

  it("is harmless without a cookie", async () => {
    const res = await request(app).post(`${API}/auth/logout`);
    expect(res.status).toBe(200);
  });
});

describe("POST /auth/register", () => {
  const post = (token: string | null, body: object) => {
    const req = request(app).post(`${API}/auth/register`);
    if (token) req.set("Authorization", `Bearer ${token}`);
    return req.send(body);
  };

  it("lets an admin create a user and never returns the hash", async () => {
    const admin = await loginAs("admin");
    const res = await post(admin.token, {
      name: "New Person",
      email: "New.Person@Test.dev",
      password: "LongEnough1",
    });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ name: "New Person", email: "new.person@test.dev", role: "staff" });
    expect(res.body.data.passwordHash).toBeUndefined();

    const stored = await User.findOne({ email: "new.person@test.dev" }).select("+passwordHash");
    expect(stored!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(stored!.passwordHash).not.toContain("LongEnough1");

    expect((await login("new.person@test.dev", "LongEnough1")).status).toBe(200);
  });

  it("forbids non-admins and anonymous callers", async () => {
    const staff = await loginAs("staff");
    const body = { name: "A B", email: "ab@test.dev", password: "LongEnough1" };
    expect((await post(staff.token, body)).status).toBe(403);
    expect((await post(null, body)).status).toBe(401);
  });

  it("rejects a duplicate email", async () => {
    const admin = await loginAs("admin");
    const existing = await createUser("staff");
    const res = await post(admin.token, { name: "Dup Dup", email: existing.email, password: "LongEnough1" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EMAIL_TAKEN");
  });

  it.each([
    ["a short password", { name: "A B", email: "a@b.dev", password: "short" }],
    ["a password over 72 characters", { name: "A B", email: "a@b.dev", password: "x".repeat(73) }],
    ["an invalid email", { name: "A B", email: "nope", password: "LongEnough1" }],
    ["an unknown role", { name: "A B", email: "a@b.dev", password: "LongEnough1", role: "owner" }],
  ])("rejects %s", async (_label, body) => {
    const admin = await loginAs("admin");
    const res = await post(admin.token, body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});