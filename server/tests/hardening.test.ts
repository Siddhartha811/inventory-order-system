import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import bcrypt from "bcryptjs";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { User } from "../src/models/User";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { PASSWORD, cookiesOf, createUser, loginAs, loginRaw, refreshCookie, refreshWith } from "./helpers/auth";

const API = "/api/v1";

beforeAll(setupDb);
beforeEach(clearDb);
afterAll(teardownDb);

describe("refresh token races", () => {
  it("answers a just-rotated token with a retryable 409 and keeps the session alive", async () => {
    const user = await createUser("staff");
    const first = refreshCookie(cookiesOf(await loginRaw(user.email)));
    const second = refreshCookie(cookiesOf(await refreshWith(first)));

    const replay = await refreshWith(first);
    expect(replay.status).toBe(409);
    expect(replay.body.error.code).toBe("REFRESH_RACE");
    expect(replay.body.data).toBeUndefined(); // no tokens issued
    expect(replay.headers["set-cookie"]).toBeUndefined();

    expect((await refreshWith(second)).status).toBe(200); // the session survived
  });

  it("does not sign out other devices when a logged-out cookie is replayed", async () => {
    const user = await createUser("staff");
    const deviceA = refreshCookie(cookiesOf(await loginRaw(user.email)));
    const deviceB = refreshCookie(cookiesOf(await loginRaw(user.email)));

    await request(app).post(`${API}/auth/logout`).set("Cookie", deviceA);
    const stale = await refreshWith(deviceA);
    expect(stale.status).toBe(401);
    expect(stale.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    expect((await refreshWith(deviceB)).status).toBe(200);
  });
});

describe("user creation is audited", () => {
  const register = (token: string, body: object) =>
    request(app).post(`${API}/auth/register`).set("Authorization", `Bearer ${token}`).send(body);

  it("records who created whom, without the password hash", async () => {
    const admin = await loginAs("admin");
    const res = await register(admin.token, {
      name: "New Person",
      email: "new.person@test.dev",
      password: "LongEnough1",
      role: "manager",
    });
    expect(res.status).toBe(201);

    const audit = await AuditLog.findOne({ action: "USER_CREATED" }).lean();
    expect(String(audit!.entityId)).toBe(res.body.data.id);
    expect(String(audit!.actorId)).toBe(admin.user.id);
    expect(audit).toMatchObject({ entityType: "User", actorRole: "admin", before: null });
    expect(audit!.after).toEqual({
      name: "New Person",
      email: "new.person@test.dev",
      role: "manager",
      isActive: true,
    });
    expect(JSON.stringify(audit)).not.toMatch(/\$2[aby]\$/);
  });

  it("writes nothing when the registration is rejected", async () => {
    const admin = await loginAs("admin");
    const body = { name: "Dup Dup", email: "dup@test.dev", password: "LongEnough1" };
    expect((await register(admin.token, body)).status).toBe(201);
    expect((await register(admin.token, body)).status).toBe(409);
    expect(await AuditLog.countDocuments({ action: "USER_CREATED" })).toBe(1);
  });
});

describe("POST /auth/change-password", () => {
  const change = (token: string, body: object) =>
    request(app).post(`${API}/auth/change-password`).set("Authorization", `Bearer ${token}`).send(body);

  it("changes the password and signs out every other session", async () => {
    const user = await createUser("staff");
    const session = await loginRaw(user.email);
    const token = session.body.data.accessToken as string;
    const thisDevice = refreshCookie(cookiesOf(session));
    const otherDevice = refreshCookie(cookiesOf(await loginRaw(user.email)));

    const res = await change(token, { currentPassword: PASSWORD, newPassword: "BrandNewPass9" });
    expect(res.status).toBe(200);
    expect(typeof res.body.data.accessToken).toBe("string");
    const newCookie = refreshCookie(cookiesOf(res));
    expect(newCookie).not.toBe("");

    expect((await loginRaw(user.email, PASSWORD)).status).toBe(401);
    expect((await loginRaw(user.email, "BrandNewPass9")).status).toBe(200);

    expect((await refreshWith(newCookie)).status).toBe(200); // the caller's new session works
    expect((await refreshWith(thisDevice)).status).toBe(401); // old sessions are gone
    expect((await refreshWith(otherDevice)).status).toBe(401);
  });

  it("stores a new bcrypt hash and audits the change without leaking it", async () => {
    const user = await createUser("staff");
    const token = (await loginRaw(user.email)).body.data.accessToken as string;
    const before = (await User.findById(user._id).select("+passwordHash"))!.passwordHash;

    await change(token, { currentPassword: PASSWORD, newPassword: "BrandNewPass9" });

    const after = (await User.findById(user._id).select("+passwordHash"))!.passwordHash;
    expect(after).not.toBe(before);
    expect(await bcrypt.compare("BrandNewPass9", after)).toBe(true);

    const audit = await AuditLog.findOne({ action: "USER_PASSWORD_CHANGED" }).lean();
    expect(String(audit!.entityId)).toBe(user.id);
    expect(audit!.changedFields).toEqual(["passwordChangedAt"]);
    expect(JSON.stringify(audit)).not.toContain(after);
  });

  it("rejects a wrong current password and changes nothing", async () => {
    const user = await createUser("staff");
    const session = await loginRaw(user.email);
    const token = session.body.data.accessToken as string;
    const cookie = refreshCookie(cookiesOf(session));
    const before = (await User.findById(user._id).select("+passwordHash"))!.passwordHash;

    const res = await change(token, { currentPassword: "not-my-password", newPassword: "BrandNewPass9" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_CURRENT_PASSWORD");

    expect((await User.findById(user._id).select("+passwordHash"))!.passwordHash).toBe(before);
    expect((await refreshWith(cookie)).status).toBe(200); // sessions untouched
    expect(await AuditLog.countDocuments({ action: "USER_PASSWORD_CHANGED" })).toBe(0);
  });

  it("rejects reusing the same password", async () => {
    const { token } = await loginAs("staff");
    const res = await change(token, { currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("PASSWORD_UNCHANGED");
  });

  it.each([
    ["too short", "short"],
    ["longer than 72 characters", "x".repeat(73)],
  ])("rejects a new password that is %s", async (_label, newPassword) => {
    const { token } = await loginAs("staff");
    const res = await change(token, { currentPassword: PASSWORD, newPassword });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("requires authentication", async () => {
    const res = await request(app)
      .post(`${API}/auth/change-password`)
      .send({ currentPassword: PASSWORD, newPassword: "BrandNewPass9" });
    expect(res.status).toBe(401);
  });
});