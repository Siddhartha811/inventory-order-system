import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import { apiCreateProduct, bearer, type ProductDto } from "./helpers/catalog";

const API = "/api/v1";
const OBJECT_ID = "507f1f77bcf86cd799439011";

let admin: Awaited<ReturnType<typeof loginAs>>;
let product: ProductDto;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
  product = await apiCreateProduct(admin.token, { initialStock: 10 });
});
afterAll(teardownDb);

const adjust = (body: object, id = product.id) =>
  request(app).post(`${API}/products/${id}/stock-adjustments`).set(bearer(admin.token)).send(body);

const stockNow = async () => (await Product.findById(product.id).lean())!.stock;

// After a rejected adjustment nothing may have changed
async function expectUntouched() {
  expect(await stockNow()).toBe(10);
  expect(await StockMovement.countDocuments({ productId: product.id })).toBe(1); // just the initial stock
  expect(await AuditLog.countDocuments({ action: "STOCK_ADJUSTED" })).toBe(0);
}

describe("POST /products/:id/stock-adjustments", () => {
  it("restocks, writing a ledger row and an audit row", async () => {
    const res = await adjust({ type: "restock", quantityDelta: 5, note: "Supplier delivery" });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ productId: product.id, stockBefore: 10, stockAfter: 15 });
    expect(await stockNow()).toBe(15);

    const movement = await StockMovement.findById(res.body.data.movementId).lean();
    expect(movement).toMatchObject({ type: "restock", quantityDelta: 5, stockAfter: 15, note: "Supplier delivery" });

    const audit = await AuditLog.findOne({ action: "STOCK_ADJUSTED" }).lean();
    expect(audit!.before).toEqual({ stock: 10 });
    expect(audit!.after).toEqual({ stock: 15 });
    expect(audit!.changedFields).toEqual(["stock"]);
  });

  it("records a manual correction as an adjustment", async () => {
    const res = await adjust({ type: "adjustment", quantityDelta: -4, note: "Damaged in storage" });
    expect(res.status).toBe(201);
    expect(await stockNow()).toBe(6);
    const movement = await StockMovement.findById(res.body.data.movementId).lean();
    expect(movement).toMatchObject({ type: "adjustment", quantityDelta: -4, stockAfter: 6 });
  });

  it("allows reducing stock to exactly zero", async () => {
    const res = await adjust({ type: "adjustment", quantityDelta: -10, note: "Recount found none" });
    expect(res.status).toBe(201);
    expect(res.body.data.stockAfter).toBe(0);
  });

  it("refuses to go below zero and changes nothing", async () => {
    const res = await adjust({ type: "adjustment", quantityDelta: -11, note: "Too many" });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
    await expectUntouched();
  });

  it.each([
    ["a negative restock", { type: "restock", quantityDelta: -5 }],
    ["a zero quantity", { type: "restock", quantityDelta: 0 }],
    ["an adjustment without a reason", { type: "adjustment", quantityDelta: -1 }],
    ["an adjustment with a too-short reason", { type: "adjustment", quantityDelta: -1, note: "x" }],
    ["a fractional quantity", { type: "restock", quantityDelta: 1.5 }],
    ["an unknown type", { type: "sale", quantityDelta: 1 }],
    ["an over-long note", { type: "adjustment", quantityDelta: 1, note: "n".repeat(301) }],
  ])("rejects %s and changes nothing", async (_label, body) => {
    const res = await adjust(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    await expectUntouched();
  });

  it("returns 404 for an unknown product", async () => {
    const res = await adjust({ type: "restock", quantityDelta: 1 }, OBJECT_ID);
    expect(res.status).toBe(404);
  });

  it("keeps the ledger equal to the stock after a series of changes", async () => {
    await adjust({ type: "restock", quantityDelta: 5 });
    await adjust({ type: "adjustment", quantityDelta: -3, note: "Lost items" });
    await adjust({ type: "restock", quantityDelta: 20 });
    await adjust({ type: "adjustment", quantityDelta: -12, note: "Return to supplier" });

    const movements = await StockMovement.find({ productId: product.id }).sort({ _id: 1 }).lean();
    let running = 0;
    for (const m of movements) {
      running += m.quantityDelta;
      expect(m.stockAfter).toBe(running);
    }
    expect(running).toBe(await stockNow());
    expect(running).toBe(20); // 10 + 5 - 3 + 20 - 12
  });

  it("never lets parallel decrements push stock below zero", async () => {
    // stock is 10; five requests each remove 3, so exactly three can succeed
    const results = await Promise.all(
      Array.from({ length: 5 }, () => adjust({ type: "adjustment", quantityDelta: -3, note: "parallel test" }))
    );

    const ok = results.filter((r) => r.status === 201);
    const rejected = results.filter((r) => r.status === 409);
    expect(ok).toHaveLength(3);
    expect(rejected).toHaveLength(2);
    rejected.forEach((r) => expect(r.body.error.code).toBe("INSUFFICIENT_STOCK"));

    expect(await stockNow()).toBe(1);
    expect(await StockMovement.countDocuments({ productId: product.id })).toBe(1 + 3);
    expect(await AuditLog.countDocuments({ action: "STOCK_ADJUSTED" })).toBe(3);
  });
});

describe("GET /products/:id/stock-movements", () => {
  const history = (query = "", id = product.id) =>
    request(app).get(`${API}/products/${id}/stock-movements${query}`).set(bearer(admin.token));

  it("lists the history newest first", async () => {
    await new Promise((r) => setTimeout(r, 5));
    await adjust({ type: "restock", quantityDelta: 5 });
    await new Promise((r) => setTimeout(r, 5));
    await adjust({ type: "adjustment", quantityDelta: -2, note: "Counted again" });

    const res = await history();
    expect(res.status).toBe(200);
    expect(res.body.meta.total).toBe(3);
    expect(res.body.data.map((m: { quantityDelta: number }) => m.quantityDelta)).toEqual([-2, 5, 10]);
    expect(res.body.data[0]).toMatchObject({ type: "adjustment", stockAfter: 13, note: "Counted again" });
  });

  it("paginates", async () => {
    await adjust({ type: "restock", quantityDelta: 1 });
    await adjust({ type: "restock", quantityDelta: 1 });
    const res = await history("?limit=2&page=2");
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
  });

  it("returns 404 for an unknown product and 400 for a bad limit", async () => {
    expect((await history("", OBJECT_ID)).status).toBe(404);
    expect((await history("?limit=500")).status).toBe(400);
  });
});