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
let widget: ProductDto;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
  widget = await apiCreateProduct(admin.token, { sku: "WG-1", name: "Widget", pricePaise: 10000, initialStock: 10 });
});
afterAll(teardownDb);

const stockOf = async (id: string) => (await Product.findById(id).lean())!.stock;

async function ledgerTotal(productId: string) {
  const rows = await StockMovement.find({ productId }).lean();
  return rows.reduce((sum, m) => sum + m.quantityDelta, 0);
}

const cancel = (id: string) =>
  request(app).post(`${API}/orders/${id}/cancel`).set(bearer(admin.token)).send({ reason: "Parallel cancel test" });

const patchStatus = (id: string, status: string) =>
  request(app).patch(`${API}/orders/${id}/status`).set(bearer(admin.token)).send({ status });

const adjust = (productId: string, body: object) =>
  request(app).post(`${API}/products/${productId}/stock-adjustments`).set(bearer(admin.token)).send(body);

describe("duplicate requests", () => {
  it("turns 10 identical parallel requests into exactly one order", async () => {
    const key = newKey();
    const results = await Promise.all(
      Array.from({ length: 10 }, () => placeOrder(admin.token, [orderLine(widget, 2)], { key }))
    );

    expect(results.map((r) => r.status)).toEqual(Array(10).fill(201));
    expect(new Set(results.map((r) => r.body.data.id)).size).toBe(1);
    expect(results.filter((r) => r.headers["idempotent-replay"] === "true")).toHaveLength(9);

    expect(await Order.countDocuments()).toBe(1);
    expect(await IdempotencyKey.countDocuments()).toBe(1);
    expect(await stockOf(widget.id)).toBe(8);
    expect(await StockMovement.countDocuments({ type: "sale" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "ORDER_CREATED" })).toBe(1);
  });
});

describe("overselling", () => {
  it("lets exactly as many orders succeed as the stock allows", async () => {
    // stock 10, six orders of 3: only three can win
    const results = await Promise.all(Array.from({ length: 6 }, () => placeOrder(admin.token, [orderLine(widget, 3)])));

    const won = results.filter((r) => r.status === 201);
    const lost = results.filter((r) => r.status === 409);
    expect(won).toHaveLength(3);
    expect(lost).toHaveLength(3);
    lost.forEach((r) => expect(r.body.error.code).toBe("INSUFFICIENT_STOCK"));

    expect(await stockOf(widget.id)).toBe(1);
    expect(await Order.countDocuments()).toBe(3);
    expect(await StockMovement.countDocuments({ type: "sale" })).toBe(3);
    expect(await ledgerTotal(widget.id)).toBe(1);
  });

  it("sells the last units to exactly the right number of buyers", async () => {
    const scarce = await apiCreateProduct(admin.token, { sku: "SC-1", initialStock: 5 });
    const results = await Promise.all(Array.from({ length: 12 }, () => placeOrder(admin.token, [orderLine(scarce, 1)])));

    expect(results.filter((r) => r.status === 201)).toHaveLength(5);
    expect(results.filter((r) => r.status === 409)).toHaveLength(7);
    expect(await stockOf(scarce.id)).toBe(0);
    expect(await ledgerTotal(scarce.id)).toBe(0);
  });

  it("rolls back partial work when a later item runs out under contention", async () => {
    const one = await apiCreateProduct(admin.token, { sku: "CA-1", initialStock: 10 });
    const two = await apiCreateProduct(admin.token, { sku: "CB-1", initialStock: 10 });
    // Items are processed in id order. Make the one that sorts LAST the scarce one,
    // so losing orders have already decremented the other product before they fail.
    const [low, high] = [one, two].sort((a, b) => a.id.localeCompare(b.id));
    await adjust(high.id, { type: "adjustment", quantityDelta: -4, note: "Make this the scarce item" });

    const results = await Promise.all(
      Array.from({ length: 15 }, (_, i) =>
        placeOrder(admin.token, i % 2 ? [orderLine(low, 1), orderLine(high, 1)] : [orderLine(high, 1), orderLine(low, 1)])
      )
    );

    const won = results.filter((r) => r.status === 201);
    const lost = results.filter((r) => r.status === 409);
    expect(won).toHaveLength(6); // high had 6
    expect(lost).toHaveLength(9);
    lost.forEach((r) => expect(r.body.error.code).toBe("INSUFFICIENT_STOCK"));

    // No leaked decrements from the failed orders
    expect(await stockOf(low.id)).toBe(4);
    expect(await stockOf(high.id)).toBe(0);
    expect(await StockMovement.countDocuments({ type: "sale" })).toBe(12);
    expect(await ledgerTotal(low.id)).toBe(4);
    expect(await ledgerTotal(high.id)).toBe(0);
  });
});

describe("parallel state changes", () => {
  it("restores stock once when the same order is cancelled in parallel", async () => {
    const order = await apiCreateOrder(admin.token, [orderLine(widget, 4)]); // stock 6
    const results = await Promise.all(Array.from({ length: 5 }, () => cancel(order.id)));

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    results
      .filter((r) => r.status !== 200)
      .forEach((r) => {
        expect(r.status).toBe(409);
        expect(r.body.error.code).toBe("INVALID_STATUS_TRANSITION");
      });

    expect(await stockOf(widget.id)).toBe(10); // not more
    expect(await StockMovement.countDocuments({ type: "cancellation_restore" })).toBe(1);
    expect(await AuditLog.countDocuments({ action: "ORDER_CANCELLED" })).toBe(1);
  });

  it("records one transition when the same order is confirmed in parallel", async () => {
    const order = await apiCreateOrder(admin.token, [orderLine(widget, 1)]);
    const results = await Promise.all(Array.from({ length: 5 }, () => patchStatus(order.id, "confirmed")));

    expect(results.filter((r) => r.status === 200)).toHaveLength(1);
    expect(results.filter((r) => r.status === 409)).toHaveLength(4);

    const stored = await Order.findById(order.id).lean();
    expect(stored!.statusHistory).toHaveLength(2); // pending, confirmed
    expect(await AuditLog.countDocuments({ action: "ORDER_STATUS_CHANGED" })).toBe(1);
  });

  it("ends in a consistent state when a cancel races a shipment", async () => {
    const order = await apiCreateOrder(admin.token, [orderLine(widget, 4)]); // stock 6
    await patchStatus(order.id, "confirmed");

    const [shipped, cancelled] = await Promise.all([patchStatus(order.id, "shipped"), cancel(order.id)]);
    expect([shipped.status, cancelled.status].filter((s) => s === 200)).toHaveLength(1);

    const stored = await Order.findById(order.id).lean();
    const restores = await StockMovement.countDocuments({ type: "cancellation_restore" });

    if (stored!.status === "shipped") {
      expect(await stockOf(widget.id)).toBe(6);
      expect(restores).toBe(0);
    } else {
      expect(stored!.status).toBe("cancelled");
      expect(await stockOf(widget.id)).toBe(10);
      expect(restores).toBe(1);
    }
  });
});

describe("mixed workload", () => {
  it("keeps stock, ledger and orders consistent under parallel orders, cancels and adjustments", async () => {
    const product = await apiCreateProduct(admin.token, { sku: "MIX-1", initialStock: 60 });
    const seeded = [];
    for (let i = 0; i < 6; i++) seeded.push(await apiCreateOrder(admin.token, [orderLine(product, 2)])); // stock 48

    const operations = [
      ...seeded.slice(0, 4).map((o) => cancel(o.id)), //                                           +8
      ...Array.from({ length: 10 }, () => placeOrder(admin.token, [orderLine(product, 3)])), //   -30
      ...Array.from({ length: 4 }, () => adjust(product.id, { type: "restock", quantityDelta: 5 })), // +20
      ...Array.from({ length: 4 }, () =>
        adjust(product.id, { type: "adjustment", quantityDelta: -2, note: "mixed workload" })
      ), //                                                                                        -8
    ];
    const results = await Promise.all(operations);

    // enough stock for every interleaving, so nothing may fail
    expect(results.filter((r) => r.status >= 300).map((r) => r.status)).toEqual([]);

    const expected = 60 - 12 + 8 - 30 + 20 - 8; // 38
    expect(await stockOf(product.id)).toBe(expected);
    expect(await ledgerTotal(product.id)).toBe(expected);
    expect(await Order.countDocuments()).toBe(16);
    expect(await Order.countDocuments({ status: "cancelled" })).toBe(4);
    expect(await StockMovement.countDocuments({ type: "sale" })).toBe(16);
    expect(await StockMovement.countDocuments({ type: "cancellation_restore" })).toBe(4);
        const reconciliation = await request(app)
      .get(`${API}/reports/stock-reconciliation`)
      .set(bearer(admin.token));
    expect(reconciliation.body.data.productsWithDrift).toBe(0);
  });
});