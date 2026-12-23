import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import type { Role } from "../src/constants";
import { setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";

type Method = "get" | "post" | "patch" | "delete";
type Actor = Role | "anonymous";

const ALL: Role[] = ["admin", "manager", "staff"];
const MANAGERS: Role[] = ["admin", "manager"];
const ADMIN_ONLY: Role[] = ["admin"];
const ID = "507f1f77bcf86cd799439011";

const routes: { method: Method; path: string; allowed: Role[] }[] = [
  { method: "get", path: "/products", allowed: ALL },
  { method: "post", path: "/products", allowed: MANAGERS },
  { method: "patch", path: `/products/${ID}`, allowed: MANAGERS },
  { method: "delete", path: `/products/${ID}`, allowed: MANAGERS },
  { method: "post", path: `/products/${ID}/stock-adjustments`, allowed: MANAGERS },
  { method: "get", path: `/products/${ID}/stock-movements`, allowed: MANAGERS },
  { method: "get", path: "/orders", allowed: ALL },
  { method: "post", path: "/orders", allowed: ALL },
  { method: "get", path: `/orders/${ID}`, allowed: ALL },
  { method: "patch", path: `/orders/${ID}/status`, allowed: ALL },
  { method: "post", path: `/orders/${ID}/cancel`, allowed: MANAGERS },
  ...["sales-summary", "top-products", "orders-by-status", "low-stock", "inventory-valuation"].map(
    (r) => ({ method: "get" as Method, path: `/reports/${r}`, allowed: MANAGERS })
  ),
  { method: "get", path: "/audit-logs", allowed: MANAGERS },
  { method: "get", path: "/reports/stock-reconciliation", allowed: MANAGERS },

  { method: "get", path: "/users", allowed: ADMIN_ONLY },
  { method: "patch", path: `/users/${ID}`, allowed: ADMIN_ONLY },
  { method: "post", path: "/auth/register", allowed: ADMIN_ONLY },
  { method: "post", path: "/auth/change-password", allowed: ALL },
];

const cases = routes.flatMap(({ method, path, allowed }) => [
  ...(ALL as Actor[]).map((actor) => ({
    method,
    path,
    actor,
    expected: allowed.includes(actor as Role) ? "allowed" : "forbidden",
  })),
  { method, path, actor: "anonymous" as Actor, expected: "unauthenticated" },
]);

const tokens = {} as Record<Role, string>;

beforeAll(async () => {
  await setupDb();
  for (const role of ALL) tokens[role] = (await loginAs(role)).token;
});
afterAll(teardownDb);

describe("role-based access matrix", () => {
  it.each(cases)("$method $path as $actor is $expected", async ({ method, path, actor, expected }) => {
    const req = request(app)[method](`/api/v1${path}`);
    if (actor !== "anonymous") req.set("Authorization", `Bearer ${tokens[actor]}`);
    const res = method === "get" ? await req : await req.send({});

    if (expected === "forbidden") {
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    } else if (expected === "unauthenticated") {
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHENTICATED");
    } else {
      // authorized: the request may still fail validation or 404, but never auth
      expect([401, 403]).not.toContain(res.status);
    }
  });
});