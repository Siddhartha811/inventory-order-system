import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";

beforeAll(setupDb);
beforeEach(clearDb);
afterAll(teardownDb);

describe("smoke", () => {
  it("health endpoint responds", async () => {
    const res = await request(app).get("/api/v1/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ success: true, data: { status: "ok" } });
  });

  it("unknown routes use the standard error shape", async () => {
    const res = await request(app).get("/api/v1/nope");
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("NOT_FOUND");
  });

  it("logs in and reads the profile", async () => {
    const { user, token } = await loginAs("manager");
    const res = await request(app).get("/api/v1/auth/me").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.email).toBe(user.email);
    expect(res.body.data.role).toBe("manager");
  });

  it("rejects protected routes without a token", async () => {
    const res = await request(app).get("/api/v1/products");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHENTICATED");
  });
});