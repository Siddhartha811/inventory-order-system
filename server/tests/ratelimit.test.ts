import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { PASSWORD, createUser, loginAs, loginRaw } from "./helpers/auth";

const API = "/api/v1";

beforeAll(setupDb);
beforeEach(clearDb);
afterEach(() => {
  process.env.LOGIN_IP_FAILURE_LIMIT = "1000";
  process.env.LOGIN_ACCOUNT_FAILURE_LIMIT = "1000";
  process.env.PASSWORD_FAILURE_LIMIT = "1000";
  process.env.API_RATE_LIMIT = "100000";
});
afterAll(teardownDb);

describe("login rate limiting", () => {
  it("blocks an IP after too many failed logins, even with correct credentials", async () => {
    process.env.LOGIN_IP_FAILURE_LIMIT = "3";
    const user = await createUser("staff");

    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await loginRaw(`ghost${i}@test.dev`, "wrong")).status);
    expect(statuses).toEqual([401, 401, 401, 429]);

    const blocked = await loginRaw(user.email, PASSWORD);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers["retry-after"]).toBeDefined();
  });

  it("locks one account after repeated failures without affecting others", async () => {
    process.env.LOGIN_ACCOUNT_FAILURE_LIMIT = "3";
    const victim = await createUser("staff");
    const bystander = await createUser("staff");

    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) statuses.push((await loginRaw(victim.email, "wrong")).status);
    expect(statuses).toEqual([401, 401, 401, 429]);

    expect((await loginRaw(victim.email, PASSWORD)).status).toBe(429);
    expect((await loginRaw(bystander.email, PASSWORD)).status).toBe(200);
  });

  it("does not count successful logins", async () => {
    process.env.LOGIN_ACCOUNT_FAILURE_LIMIT = "3";
    const user = await createUser("staff");

    for (let i = 0; i < 5; i++) expect((await loginRaw(user.email, PASSWORD)).status).toBe(200);

    const failures: number[] = [];
    for (let i = 0; i < 4; i++) failures.push((await loginRaw(user.email, "wrong")).status);
    expect(failures).toEqual([401, 401, 401, 429]);
  });
});

describe("password change rate limiting", () => {
  it("throttles repeated wrong current passwords", async () => {
    process.env.PASSWORD_FAILURE_LIMIT = "2";
    const { token } = await loginAs("staff");
    const attempt = () =>
      request(app)
        .post(`${API}/auth/change-password`)
        .set("Authorization", `Bearer ${token}`)
        .send({ currentPassword: "wrong-password", newPassword: "BrandNewPass9" });

    expect((await attempt()).status).toBe(400);
    expect((await attempt()).status).toBe(400);
    const third = await attempt();
    expect(third.status).toBe(429);
    expect(third.body.error.code).toBe("RATE_LIMITED");
  });
});

// Keep this last: it throttles the whole API for this test file
describe("global API rate limiting", () => {
  it("eventually throttles a flood from one IP and advertises the limit", async () => {
    process.env.API_RATE_LIMIT = "5";

    const responses = [];
    for (let i = 0; i < 20; i++) responses.push(await request(app).get(`${API}/auth/me`));

    expect(responses.map((r) => r.status)).toContain(429);
    expect(responses[0].headers["ratelimit-policy"]).toBeDefined();
    expect(responses[0].headers["x-ratelimit-limit"]).toBeUndefined();
  });
});