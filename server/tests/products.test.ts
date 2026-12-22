import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import { apiCreateProduct, bearer } from "./helpers/catalog";

const API = "/api/v1";
const OBJECT_ID = "507f1f77bcf86cd799439011";

let admin: Awaited<ReturnType<typeof loginAs>>;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
});
afterAll(teardownDb);

const auth = () => bearer(admin.token);

describe("POST /products", () => {
  it("creates a product, normalises the SKU, and writes the ledger and audit rows", async () => {
    const res = await request(app)
      .post(`${API}/products`)
      .set(auth())
      .send({ sku: " kb-100 ", name: "Keyboard", pricePaise: 349900, initialStock: 25, reorderLevel: 5 });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      sku: "KB-100",
      name: "Keyboard",
      pricePaise: 349900,
      stock: 25,
      reorderLevel: 5,
      isActive: true,
    });

    const movements = await StockMovement.find({ productId: res.body.data.id }).lean();
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({ type: "restock", quantityDelta: 25, stockAfter: 25, note: "Initial stock" });
    expect(String(movements[0].performedBy)).toBe(admin.user.id);

    const audit = await AuditLog.findOne({ action: "PRODUCT_CREATED" }).lean();
    expect(audit).toMatchObject({ entityType: "Product", actorRole: "admin", before: null });
    expect(audit!.after).toMatchObject({ sku: "KB-100", stock: 25 });
    expect(String(audit!.entityId)).toBe(res.body.data.id);
    // the audit row can be traced back to the exact HTTP request
    expect(audit!.requestId).toBe(res.headers["x-request-id"]);
  });

  it("writes no ledger row when there is no initial stock, and applies defaults", async () => {
    const res = await request(app)
      .post(`${API}/products`)
      .set(auth())
      .send({ sku: "NO-STOCK", name: "No Stock", pricePaise: 100 });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ stock: 0, reorderLevel: 0 });
    expect(await StockMovement.countDocuments()).toBe(0);
  });

  it("rejects a duplicate SKU regardless of case, with no side effects", async () => {
    await apiCreateProduct(admin.token, { sku: "DUP-1" });
    const res = await request(app)
      .post(`${API}/products`)
      .set(auth())
      .send({ sku: "dup-1", name: "Another", pricePaise: 100 });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DUPLICATE_SKU");
    expect(await Product.countDocuments()).toBe(1);
    expect(await AuditLog.countDocuments({ action: "PRODUCT_CREATED" })).toBe(1);
  });

  it.each([
    ["a missing name", { sku: "A-1", pricePaise: 100 }],
    ["a negative price", { sku: "A-1", name: "Item", pricePaise: -1 }],
    ["a fractional price", { sku: "A-1", name: "Item", pricePaise: 10.5 }],
    ["a price sent as a string", { sku: "A-1", name: "Item", pricePaise: "100" }],
    ["illegal SKU characters", { sku: "bad sku!", name: "Item", pricePaise: 100 }],
    ["negative initial stock", { sku: "A-1", name: "Item", pricePaise: 100, initialStock: -5 }],
    ["fractional initial stock", { sku: "A-1", name: "Item", pricePaise: 100, initialStock: 1.5 }],
    ["an over-long name", { sku: "A-1", name: "x".repeat(121), pricePaise: 100 }],
  ])("rejects %s", async (_label, body) => {
    const res = await request(app).post(`${API}/products`).set(auth()).send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(await Product.countDocuments()).toBe(0);
  });
});

describe("PATCH /products/:id", () => {
  it("updates allowed fields and records exactly what changed", async () => {
    const p = await apiCreateProduct(admin.token, { pricePaise: 10000 });
    const res = await request(app).patch(`${API}/products/${p.id}`).set(auth()).send({ pricePaise: 12500 });

    expect(res.status).toBe(200);
    expect(res.body.data.pricePaise).toBe(12500);

    const audit = await AuditLog.findOne({ action: "PRODUCT_UPDATED" }).lean();
    expect(audit!.changedFields).toEqual(["pricePaise"]);
    expect(audit!.before).toMatchObject({ pricePaise: 10000 });
    expect(audit!.after).toMatchObject({ pricePaise: 12500 });
  });

  it.each([
    ["sku", { sku: "HACKED" }],
    ["stock", { stock: 9999 }],
    ["isActive", { isActive: false }],
  ])("refuses to change %s through an update", async (field, body) => {
    const p = await apiCreateProduct(admin.token);
    const res = await request(app).patch(`${API}/products/${p.id}`).set(auth()).send(body);

    expect(res.status).toBe(400);
    const stored = await Product.findById(p.id).lean();
    expect(stored![field as "sku" | "stock" | "isActive"]).toBe(p[field as "sku" | "stock" | "isActive"]);
  });

  it("rejects an empty update", async () => {
    const p = await apiCreateProduct(admin.token);
    const res = await request(app).patch(`${API}/products/${p.id}`).set(auth()).send({});
    expect(res.status).toBe(400);
  });

  it("does not write an audit row when nothing changed", async () => {
    const p = await apiCreateProduct(admin.token, { name: "Same Name" });
    const res = await request(app).patch(`${API}/products/${p.id}`).set(auth()).send({ name: "Same Name" });

    expect(res.status).toBe(200);
    expect(await AuditLog.countDocuments({ action: "PRODUCT_UPDATED" })).toBe(0);
  });

  it("returns 404 for an unknown product and 400 for a malformed id", async () => {
    const missing = await request(app).patch(`${API}/products/${OBJECT_ID}`).set(auth()).send({ name: "Whatever" });
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe("NOT_FOUND");

    const malformed = await request(app).patch(`${API}/products/not-an-id`).set(auth()).send({ name: "Whatever" });
    expect(malformed.status).toBe(400);
  });
});

describe("DELETE /products/:id (archive)", () => {
  it("archives instead of deleting, and is idempotent", async () => {
    const p = await apiCreateProduct(admin.token);

    const first = await request(app).delete(`${API}/products/${p.id}`).set(auth());
    expect(first.status).toBe(200);
    expect(first.body.data.isActive).toBe(false);

    const second = await request(app).delete(`${API}/products/${p.id}`).set(auth());
    expect(second.status).toBe(200);

    expect(await Product.countDocuments({ _id: p.id })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "PRODUCT_ARCHIVED" })).toBe(1);

    const read = await request(app).get(`${API}/products/${p.id}`).set(auth());
    expect(read.status).toBe(200);
    expect(read.body.data.isActive).toBe(false);
  });
});

describe("GET /products", () => {
  let keyboardId: string;

  beforeEach(async () => {
    await apiCreateProduct(admin.token, { sku: "MS-1", name: "Mouse", initialStock: 1, reorderLevel: 5 });
    const keyboard = await apiCreateProduct(admin.token, { sku: "KB-1", name: "Keyboard", initialStock: 20, reorderLevel: 5 });
    await apiCreateProduct(admin.token, { sku: "MN-1", name: "Monitor", initialStock: 3, reorderLevel: 3 });
    keyboardId = keyboard.id;
  });

  const list = (query = "") => request(app).get(`${API}/products${query}`).set(auth());
  const names = (res: { body: { data: { name: string }[] } }) => res.body.data.map((p) => p.name).sort();

  it("lists everything with pagination metadata", async () => {
    const res = await list();
    expect(res.status).toBe(200);
    expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
    expect(res.body.data).toHaveLength(3);
  });

  it("searches name and SKU case-insensitively", async () => {
    expect(names(await list("?search=mouse"))).toEqual(["Mouse"]);
    expect(names(await list("?search=kb-1"))).toEqual(["Keyboard"]);
  });

  it("treats search text literally, not as a regular expression", async () => {
    expect((await list("?search=.*")).body.data).toHaveLength(0);
    const parens = await list("?search=(");
    expect(parens.status).toBe(200);
    expect(parens.body.data).toHaveLength(0);
  });

  it("filters low stock (at or below the reorder level)", async () => {
    expect(names(await list("?lowStock=true"))).toEqual(["Monitor", "Mouse"]);
  });

  it("filters by active status", async () => {
    await request(app).delete(`${API}/products/${keyboardId}`).set(auth());
    expect(names(await list("?isActive=false"))).toEqual(["Keyboard"]);
    expect(names(await list("?isActive=true"))).toEqual(["Monitor", "Mouse"]);
  });

  it("paginates", async () => {
    const res = await list("?limit=2&page=2");
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it.each(["?limit=1000", "?page=0", "?isActive=maybe"])("rejects the bad query %s", async (query) => {
    const res = await list(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("is readable by staff", async () => {
    const staff = await loginAs("staff");
    const res = await request(app).get(`${API}/products`).set(bearer(staff.token));
    expect(res.status).toBe(200);
  });
});

describe("GET /products/:id", () => {
  it("returns one product, 404 when missing, 400 when malformed", async () => {
    const p = await apiCreateProduct(admin.token);
    expect((await request(app).get(`${API}/products/${p.id}`).set(auth())).body.data.sku).toBe(p.sku);
    expect((await request(app).get(`${API}/products/${OBJECT_ID}`).set(auth())).status).toBe(404);
    expect((await request(app).get(`${API}/products/xyz`).set(auth())).status).toBe(400);
  });
});