import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { IdempotencyKey } from "../src/models/IdempotencyKey";
import { Order } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import { apiCreateProduct, bearer, newKey, orderLine, placeOrder, type ProductDto } from "./helpers/catalog";

const API = "/api/v1";

let admin: Awaited<ReturnType<typeof loginAs>>;
let manager: Awaited<ReturnType<typeof loginAs>>;
let keyboard: ProductDto;
let mouse: ProductDto;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
  manager = await loginAs("manager");
  keyboard = await apiCreateProduct(admin.token, { sku: "KB-1", name: "Keyboard", pricePaise: 349900, initialStock: 10 });
  mouse = await apiCreateProduct(admin.token, { sku: "MS-1", name: "Mouse", pricePaise: 99900, initialStock: 3 });
});
afterAll(teardownDb);

const stockOf = async (id: string) => (await Product.findById(id).lean())!.stock;

type Change = {
  items?: { productId: string; quantity: number }[];
  customerName?: string;
  customerEmail?: string;
};

// Built lazily: the products only exist once beforeEach has run
const variants: [string, (k: ProductDto, m: ProductDto) => Change][] = [
  ["a different quantity", (k) => ({ items: [orderLine(k, 3)] })],
  ["an extra product", (k, m) => ({ items: [orderLine(k, 2), orderLine(m, 1)] })],
  ["a different customer name", () => ({ customerName: "Someone Else" })],
  ["a different customer email", () => ({ customerEmail: "other@test.dev" })],
];

describe("idempotent order creation", () => {
  it("creates the order once and replays the stored response", async () => {
    const key = newKey();
    const first = await placeOrder(admin.token, [orderLine(keyboard, 2)], { key });
    const second = await placeOrder(admin.token, [orderLine(keyboard, 2)], { key });

    expect(first.status).toBe(201);
    expect(first.headers["idempotent-replay"]).toBeUndefined();
    expect(second.status).toBe(201);
    expect(second.headers["idempotent-replay"]).toBe("true");
    expect(second.body).toEqual(first.body);

    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(keyboard.id)).toBe(8);
    expect(await StockMovement.countDocuments({ type: "sale" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "ORDER_CREATED" })).toBe(1);
  });

  it("treats the order of items as irrelevant", async () => {
    const key = newKey();
    await placeOrder(admin.token, [orderLine(keyboard, 1), orderLine(mouse, 1)], { key });
    const res = await placeOrder(admin.token, [orderLine(mouse, 1), orderLine(keyboard, 1)], { key });

    expect(res.status).toBe(201);
    expect(res.headers["idempotent-replay"]).toBe("true");
    expect(await Order.countDocuments()).toBe(1);
  });

  it.each(variants)("rejects the same key reused with %s", async (_label, makeChange) => {
    const change = makeChange(keyboard, mouse);
    const key = newKey();
    await placeOrder(admin.token, [orderLine(keyboard, 2)], { key });

    const res = await placeOrder(admin.token, change.items ?? [orderLine(keyboard, 2)], {
      key,
      customerName: change.customerName,
      customerEmail: change.customerEmail,
    });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REUSED");
    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(keyboard.id)).toBe(8);
  });

  it("scopes keys to the user who created them", async () => {
    const key = newKey();
    const a = await placeOrder(admin.token, [orderLine(keyboard, 1)], { key });
    const b = await placeOrder(manager.token, [orderLine(keyboard, 1)], { key });

    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(b.headers["idempotent-replay"]).toBeUndefined();
    expect(b.body.data.id).not.toBe(a.body.data.id);
    expect(await Order.countDocuments()).toBe(2);
  });

  it("does not burn the key when the first attempt fails", async () => {
    const key = newKey();
    const failed = await placeOrder(admin.token, [orderLine(mouse, 4)], { key });
    expect(failed.status).toBe(409);
    expect(await IdempotencyKey.countDocuments()).toBe(0);

    await request(app)
      .post(`${API}/products/${mouse.id}/stock-adjustments`)
      .set(bearer(admin.token))
      .send({ type: "restock", quantityDelta: 5 });

    const retry = await placeOrder(admin.token, [orderLine(mouse, 4)], { key });
    expect(retry.status).toBe(201);
    expect(retry.headers["idempotent-replay"]).toBeUndefined();
    expect(await Order.countDocuments()).toBe(1);
  });

  it("replays the response as it was at creation, even after the order has moved on", async () => {
    const key = newKey();
    const first = await placeOrder(admin.token, [orderLine(keyboard, 1)], { key });
    await request(app)
      .patch(`${API}/orders/${first.body.data.id}/status`)
      .set(bearer(admin.token))
      .send({ status: "confirmed" });

    const replay = await placeOrder(admin.token, [orderLine(keyboard, 1)], { key });
    expect(replay.headers["idempotent-replay"]).toBe("true");
    expect(replay.body.data.status).toBe("pending"); // the original snapshot

    const live = await request(app).get(`${API}/orders/${first.body.data.id}`).set(bearer(admin.token));
    expect(live.body.data.status).toBe("confirmed");
  });

  it("does not recreate an order that was cancelled in the meantime", async () => {
    const key = newKey();
    const first = await placeOrder(admin.token, [orderLine(keyboard, 2)], { key });
    await request(app)
      .post(`${API}/orders/${first.body.data.id}/cancel`)
      .set(bearer(admin.token))
      .send({ reason: "Customer changed their mind" });
    expect(await stockOf(keyboard.id)).toBe(10);

    const replay = await placeOrder(admin.token, [orderLine(keyboard, 2)], { key });
    expect(replay.status).toBe(201);
    expect(replay.headers["idempotent-replay"]).toBe("true");
    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(keyboard.id)).toBe(10); // not decremented again
  });

  it("stores a 24 hour expiry on the key", async () => {
    await placeOrder(admin.token, [orderLine(keyboard, 1)]);
    const record = (await IdempotencyKey.findOne().lean()) as unknown as { expiresAt: Date; createdAt: Date };
    const ttl = record.expiresAt.getTime() - record.createdAt.getTime();
    expect(Math.abs(ttl - 24 * 60 * 60 * 1000)).toBeLessThan(60_000);
  });

  it("is backed by a unique index and a TTL index in the database", async () => {
    const indexes = await IdempotencyKey.collection.indexes();
    expect(indexes.some((i) => i.unique && i.key.userId === 1 && i.key.key === 1)).toBe(true);
    expect(indexes.some((i) => i.expireAfterSeconds === 0)).toBe(true);
  });
});