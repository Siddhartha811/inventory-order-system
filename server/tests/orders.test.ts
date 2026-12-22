import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { Types } from "mongoose";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { IdempotencyKey } from "../src/models/IdempotencyKey";
import { Order } from "../src/models/Order";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import {
  apiCreateOrder,
  apiCreateProduct,
  bearer,
  newKey,
  orderLine,
  placeOrder,
  type ProductDto,
} from "./helpers/catalog";

const API = "/api/v1";

let admin: Awaited<ReturnType<typeof loginAs>>;
let keyboard: ProductDto;
let mouse: ProductDto;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
  keyboard = await apiCreateProduct(admin.token, { sku: "KB-1", name: "Keyboard", pricePaise: 349900, initialStock: 10 });
  mouse = await apiCreateProduct(admin.token, { sku: "MS-1", name: "Mouse", pricePaise: 99900, initialStock: 3 });
});
afterAll(teardownDb);

const stockOf = async (id: string) => (await Product.findById(id).lean())!.stock;

// A failed order must leave no trace at all
async function expectNothingHappened() {
  expect(await Order.countDocuments()).toBe(0);
  expect(await IdempotencyKey.countDocuments()).toBe(0);
  expect(await StockMovement.countDocuments({ type: "sale" })).toBe(0);
  expect(await AuditLog.countDocuments({ action: "ORDER_CREATED" })).toBe(0);
  expect(await stockOf(keyboard.id)).toBe(10);
  expect(await stockOf(mouse.id)).toBe(3);
}

describe("POST /orders", () => {
  it("creates an order, computing totals and updating stock, ledger, audit and idempotency records", async () => {
    const res = await placeOrder(admin.token, [orderLine(keyboard, 2), orderLine(mouse, 1)], {
      customerEmail: "Customer@Test.dev",
    });

    expect(res.status).toBe(201);
    const order = res.body.data;
    expect(order.orderNumber).toMatch(/^ORD-\d{8}-[0-9A-F]{8}$/);
    expect(order).toMatchObject({ status: "pending", totalPaise: 799700, customerEmail: "customer@test.dev" });
    expect(order.items).toHaveLength(2);
    const kb = order.items.find((i: { sku: string }) => i.sku === "KB-1");
    expect(kb).toMatchObject({ name: "Keyboard", unitPricePaise: 349900, quantity: 2, lineTotalPaise: 699800 });
    expect(order.statusHistory).toHaveLength(1);
    expect(order.statusHistory[0]).toMatchObject({ to: "pending" });

    expect(await stockOf(keyboard.id)).toBe(8);
    expect(await stockOf(mouse.id)).toBe(2);

    const sales = await StockMovement.find({ type: "sale" }).lean();
    expect(sales).toHaveLength(2);
    const kbSale = sales.find((s) => String(s.productId) === keyboard.id)!;
    expect(kbSale).toMatchObject({ quantityDelta: -2, stockAfter: 8 });
    expect(String(kbSale.orderId)).toBe(order.id);

    const audit = await AuditLog.findOne({ action: "ORDER_CREATED" }).lean();
    expect(String(audit!.entityId)).toBe(order.id);
    expect(audit!.after).toMatchObject({ orderNumber: order.orderNumber, status: "pending", totalPaise: 799700 });
    expect(audit!.requestId).toBe(res.headers["x-request-id"]);

    const key = await IdempotencyKey.findOne().lean();
    expect(key).toMatchObject({ status: "completed", responseStatus: 201 });
    expect(String(key!.orderId)).toBe(order.id);
  });

  it("keeps the price from the moment of purchase", async () => {
    const res = await placeOrder(admin.token, [orderLine(keyboard, 1)]);
    await request(app).patch(`${API}/products/${keyboard.id}`).set(bearer(admin.token)).send({ pricePaise: 500000 });

    const read = await request(app).get(`${API}/orders/${res.body.data.id}`).set(bearer(admin.token));
    expect(read.body.data.items[0].unitPricePaise).toBe(349900);
    expect(read.body.data.totalPaise).toBe(349900);
  });

  it("ignores prices and totals sent by the client", async () => {
    const res = await request(app)
      .post(`${API}/orders`)
      .set(bearer(admin.token))
      .set("Idempotency-Key", newKey())
      .send({
        customerName: "Sneaky",
        customerEmail: "sneaky@test.dev",
        totalPaise: 1,
        items: [{ productId: keyboard.id, quantity: 1, unitPricePaise: 1, pricePaise: 1 }],
      });

    expect(res.status).toBe(201);
    expect(res.body.data.totalPaise).toBe(349900);
    expect(res.body.data.items[0].unitPricePaise).toBe(349900);
  });

  it("lets staff create orders", async () => {
    const staff = await loginAs("staff");
    const res = await placeOrder(staff.token, [orderLine(mouse, 1)]);
    expect(res.status).toBe(201);
  });

  describe("when it cannot be fulfilled", () => {
    it("rejects insufficient stock with details and no side effects", async () => {
      const res = await placeOrder(admin.token, [orderLine(mouse, 4)]);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("INSUFFICIENT_STOCK");
      expect(res.body.error.details).toMatchObject({ sku: "MS-1", available: 3 });
      await expectNothingHappened();
    });

    it("rolls back earlier items when a later item fails", async () => {
      // Items are processed in productId order. Make the item that sorts LAST fail,
      // so the first one has already been decremented when the error happens.
      const [first, second] = [keyboard, mouse].sort((a, b) => a.id.localeCompare(b.id));
      const res = await placeOrder(admin.token, [orderLine(first, 1), orderLine(second, 999)]);

      expect(res.status).toBe(409);
      await expectNothingHappened();
    });

    it("rejects an unknown product", async () => {
      const res = await placeOrder(admin.token, [{ productId: new Types.ObjectId().toString(), quantity: 1 }]);
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("PRODUCT_NOT_FOUND");
      await expectNothingHappened();
    });

    it("rejects an archived product", async () => {
      await request(app).delete(`${API}/products/${mouse.id}`).set(bearer(admin.token));
      const res = await placeOrder(admin.token, [orderLine(mouse, 1)]);
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("PRODUCT_INACTIVE");
      await expectNothingHappened();
    });
  });

  describe("validation", () => {
    type Body = { customerName: string; customerEmail: string; items: { productId: string; quantity: number }[] };
    const valid = (): Body => ({
      customerName: "Test Customer",
      customerEmail: "c@test.dev",
      items: [{ productId: keyboard.id, quantity: 1 }],
    });

    const mutations: [string, (b: Body) => unknown][] = [
      ["an empty item list", (b) => ({ ...b, items: [] })],
      ["a duplicated product", (b) => ({ ...b, items: [...b.items, ...b.items] })],
      ["a zero quantity", (b) => ({ ...b, items: [{ ...b.items[0], quantity: 0 }] })],
      ["a negative quantity", (b) => ({ ...b, items: [{ ...b.items[0], quantity: -2 }] })],
      ["a fractional quantity", (b) => ({ ...b, items: [{ ...b.items[0], quantity: 1.5 }] })],
      ["a malformed product id", (b) => ({ ...b, items: [{ productId: "nope", quantity: 1 }] })],
      ["a missing customer name", (b) => ({ ...b, customerName: "" })],
      ["an invalid customer email", (b) => ({ ...b, customerEmail: "not-an-email" })],
      [
        "more than 100 items",
        (b) => ({
          ...b,
          items: Array.from({ length: 101 }, () => ({ productId: new Types.ObjectId().toString(), quantity: 1 })),
        }),
      ],
    ];

    it.each(mutations)("rejects %s", async (_label, mutate) => {
      const res = await request(app)
        .post(`${API}/orders`)
        .set(bearer(admin.token))
        .set("Idempotency-Key", newKey())
        .send(mutate(valid()));

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      await expectNothingHappened();
    });

    it.each([
      ["a missing Idempotency-Key", undefined],
      ["a too-short Idempotency-Key", "abc"],
      ["an Idempotency-Key with illegal characters", "bad key!!"],
    ])("rejects %s", async (_label, key) => {
      const req = request(app).post(`${API}/orders`).set(bearer(admin.token));
      if (key) req.set("Idempotency-Key", key);
      const res = await req.send(valid());

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");
      await expectNothingHappened();
    });
  });
});

describe("reading orders", () => {
  it("returns one order, 404 when unknown, 400 when malformed", async () => {
    const order = await apiCreateOrder(admin.token, [orderLine(keyboard, 1)]);
    const ok = await request(app).get(`${API}/orders/${order.id}`).set(bearer(admin.token));
    expect(ok.status).toBe(200);
    expect(ok.body.data.orderNumber).toBe(order.orderNumber);

    expect((await request(app).get(`${API}/orders/${new Types.ObjectId()}`).set(bearer(admin.token))).status).toBe(404);
    expect((await request(app).get(`${API}/orders/xyz`).set(bearer(admin.token))).status).toBe(400);
  });

  describe("listing", () => {
    beforeEach(async () => {
      await apiCreateOrder(admin.token, [orderLine(keyboard, 1)], { customerEmail: "ann@test.dev" });
      await new Promise((r) => setTimeout(r, 5));
      const second = await apiCreateOrder(admin.token, [orderLine(keyboard, 1)], { customerEmail: "bob@test.dev" });
      await new Promise((r) => setTimeout(r, 5));
      await apiCreateOrder(admin.token, [orderLine(mouse, 1)], { customerEmail: "cy@test.dev" });
      await request(app)
        .patch(`${API}/orders/${second.id}/status`)
        .set(bearer(admin.token))
        .send({ status: "confirmed" });
    });

    const list = (query = "") => request(app).get(`${API}/orders${query}`).set(bearer(admin.token));
    const emails = (res: { body: { data: { customerEmail: string }[] } }) =>
      res.body.data.map((o) => o.customerEmail);

    it("lists newest first with pagination metadata", async () => {
      const res = await list();
      expect(res.body.meta).toEqual({ page: 1, limit: 20, total: 3 });
      expect(emails(res)).toEqual(["cy@test.dev", "bob@test.dev", "ann@test.dev"]);
    });

    it("filters by status and customer email", async () => {
      expect(emails(await list("?status=confirmed"))).toEqual(["bob@test.dev"]);
      expect(emails(await list("?customerEmail=ann@test.dev"))).toEqual(["ann@test.dev"]);
    });

    it("filters by date range", async () => {
      const future = new Date(Date.now() + 86_400_000).toISOString();
      expect((await list(`?from=${encodeURIComponent(future)}`)).body.data).toHaveLength(0);
      const past = new Date(Date.now() - 86_400_000).toISOString();
      expect((await list(`?from=${encodeURIComponent(past)}`)).body.data).toHaveLength(3);
    });

    it("paginates and rejects bad queries", async () => {
      const res = await list("?limit=2&page=2");
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta).toEqual({ page: 2, limit: 2, total: 3 });
      expect((await list("?status=teleported")).status).toBe(400);
    });
  });
});