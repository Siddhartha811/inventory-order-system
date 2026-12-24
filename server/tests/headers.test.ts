import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";

beforeAll(setupDb);
afterAll(teardownDb);

describe("API response headers", () => {
  it("marks authenticated responses as non-cacheable", async () => {
    const { token } = await loginAs("staff");
    const res = await request(app).get("/api/v1/products").set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
  });

  it("marks error responses as non-cacheable too", async () => {
    const res = await request(app).get("/api/v1/auth/me");
    expect(res.status).toBe(401);
    expect(res.headers["cache-control"]).toBe("no-store");
  });
});