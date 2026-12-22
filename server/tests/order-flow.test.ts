import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { Types } from "mongoose";
import request from "supertest";
import app from "../src/app";
import { AuditLog } from "../src/models/AuditLog";
import { Product } from "../src/models/Product";
import { StockMovement } from "../src/models/StockMovement";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import { apiCreateOrder, apiCreateProduct, bearer, orderLine, type ProductDto } from "./helpers/catalog";

const API = "/api/v1";

let admin: Awaited<ReturnType<typeof loginAs>>;
let manager: Awaited<ReturnType<typeof loginAs>>;
let staff: Awaited<ReturnType<typeof loginAs>>;
let widget: ProductDto;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
  manager = await loginAs("manager");
  staff = await loginAs("staff");
  widget = await apiCreateProduct(admin.token, { sku: "WG-1", name: "Widget", pricePaise: 10000, initialStock: 10 });
});
afterAll(teardownDb);

const patchStatus = (token: string, id: string, body: object) =>
  request(app).patch(`${API}/orders/${id}/status`).set(bearer(token)).send(body);

const cancel = (token: string, id: string, body: object = { reason: "Customer changed their mind" }) =>
  request(app).post(`${API}/orders/${id}/cancel`).set(bearer(token)).send(body);

const stockOf = async (id = widget.id) => (await Product.findById(id).lean())!.stock;

const newOrder = (qty = 4) => apiCreateOrder(admin.token, [orderLine(widget, qty)]);

async function advance(id: string, statuses: string[]) {
  for (const status of statuses) {
    const res = await patchStatus(admin.token, id, { status });
    expect(res.status).toBe(200);
  }
}

describe("status transitions", () => {
  it("walks the full lifecycle and records each step", async () => {
    const order = await newOrder();

    const confirmed = await patchStatus(admin.token, order.id, { status: "confirmed", reason: "Payment received" });
    expect(confirmed.status).toBe(200);
    await patchStatus(admin.token, order.id, { status: "shipped" });
    const delivered = await patchStatus(admin.token, order.id, { status: "delivered" });

    expect(delivered.body.data.status).toBe("delivered");
    const history = delivered.body.data.statusHistory;
    expect(history.map((h: { to: string }) => h.to)).toEqual(["pending", "confirmed", "shipped", "delivered"]);
    expect(history.map((h: { from?: string }) => h.from)).toEqual([undefined, "pending", "confirmed", "shipped"]);
    expect(history[1].reason).toBe("Payment received");

    const audits = await AuditLog.find({ action: "ORDER_STATUS_CHANGED" }).sort({ _id: 1 }).lean();
    expect(audits).toHaveLength(3);
    expect(audits[0].before).toEqual({ status: "pending" });
    expect(audits[0].after).toEqual({ status: "confirmed" });
  });

  it.each([
    ["pending to shipped", [], "shipped"],
    ["pending to delivered", [], "delivered"],
    ["pending to pending", [], "pending"],
    ["confirmed to delivered", ["confirmed"], "delivered"],
    ["shipped back to confirmed", ["confirmed", "shipped"], "confirmed"],
  ])("rejects %s", async (_label, setup, target) => {
    const order = await newOrder();
    await advance(order.id, setup);

    const res = await patchStatus(admin.token, order.id, { status: target });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATUS_TRANSITION");
    expect(res.body.error.details).toMatchObject({ to: target });

    const read = await request(app).get(`${API}/orders/${order.id}`).set(bearer(admin.token));
    expect(read.body.data.statusHistory).toHaveLength(setup.length + 1);
  });

  it("points cancellation at the cancel endpoint and rejects bad input", async () => {
    const order = await newOrder();

    const viaPatch = await patchStatus(admin.token, order.id, { status: "cancelled" });
    expect(viaPatch.status).toBe(400);
    expect(viaPatch.body.error.code).toBe("USE_CANCEL_ENDPOINT");

    expect((await patchStatus(admin.token, order.id, { status: "teleported" })).status).toBe(400);
    expect((await patchStatus(admin.token, order.id, { status: "confirmed", reason: "x" })).status).toBe(400);
    expect(await stockOf()).toBe(6);
  });

  it("lets staff confirm and ship, but only a manager or admin deliver", async () => {
    const order = await newOrder();
    expect((await patchStatus(staff.token, order.id, { status: "confirmed" })).status).toBe(200);
    expect((await patchStatus(staff.token, order.id, { status: "shipped" })).status).toBe(200);

    const denied = await patchStatus(staff.token, order.id, { status: "delivered" });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("FORBIDDEN");
    const stillShipped = await request(app).get(`${API}/orders/${order.id}`).set(bearer(staff.token));
    expect(stillShipped.body.data.status).toBe("shipped");

    expect((await patchStatus(manager.token, order.id, { status: "delivered" })).status).toBe(200);
  });

  it("treats delivered as final", async () => {
    const order = await newOrder();
    await advance(order.id, ["confirmed", "shipped", "delivered"]);

    expect((await patchStatus(admin.token, order.id, { status: "confirmed" })).status).toBe(409);
    expect((await cancel(admin.token, order.id)).status).toBe(409);
  });

  it("returns 404 for an unknown order", async () => {
    const res = await patchStatus(admin.token, new Types.ObjectId().toString(), { status: "confirmed" });
    expect(res.status).toBe(404);
  });
});

describe("cancellation", () => {
  it("restores stock and writes ledger, history and audit records", async () => {
    const order = await newOrder(4);
    expect(await stockOf()).toBe(6);

    const res = await cancel(admin.token, order.id, { reason: "Customer changed their mind" });
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("cancelled");
    expect(await stockOf()).toBe(10);

    const restores = await StockMovement.find({ type: "cancellation_restore" }).lean();
    expect(restores).toHaveLength(1);
    expect(restores[0]).toMatchObject({ quantityDelta: 4, stockAfter: 10 });
    expect(String(restores[0].orderId)).toBe(order.id);

    const last = res.body.data.statusHistory.at(-1);
    expect(last).toMatchObject({ from: "pending", to: "cancelled", reason: "Customer changed their mind" });

    const audit = await AuditLog.findOne({ action: "ORDER_CANCELLED" }).lean();
    expect(audit!.before).toEqual({ status: "pending" });
    expect(audit!.after).toMatchObject({ status: "cancelled", cancelReason: "Customer changed their mind" });
    expect(audit!.after.restoredItems).toHaveLength(1);
  });

  it("can cancel a confirmed order", async () => {
    const order = await newOrder(4);
    await advance(order.id, ["confirmed"]);
    expect((await cancel(manager.token, order.id)).status).toBe(200);
    expect(await stockOf()).toBe(10);
  });

  it.each([
    ["shipped", ["confirmed", "shipped"]],
    ["delivered", ["confirmed", "shipped", "delivered"]],
  ])("cannot cancel an order that is already %s", async (_label, setup) => {
    const order = await newOrder(4);
    await advance(order.id, setup);

    const res = await cancel(admin.token, order.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("INVALID_STATUS_TRANSITION");
    expect(await stockOf()).toBe(6);
    expect(await StockMovement.countDocuments({ type: "cancellation_restore" })).toBe(0);
  });

  it("restores stock only once, even if cancelled twice", async () => {
    const order = await newOrder(4);
    expect((await cancel(admin.token, order.id)).status).toBe(200);
    const second = await cancel(admin.token, order.id);

    expect(second.status).toBe(409);
    expect(await stockOf()).toBe(10); // not 14
    expect(await StockMovement.countDocuments({ type: "cancellation_restore" })).toBe(1);
  });

  it("requires a reason", async () => {
    const order = await newOrder(4);
    expect((await cancel(admin.token, order.id, {})).status).toBe(400);
    expect((await cancel(admin.token, order.id, { reason: "ab" })).status).toBe(400);
    expect(await stockOf()).toBe(6);
  });

  it("is not allowed for staff", async () => {
    const order = await newOrder(4);
    const res = await cancel(staff.token, order.id);
    expect(res.status).toBe(403);
    expect(await stockOf()).toBe(6);
  });

  it("restores stock even if the product was archived after the order", async () => {
    const order = await newOrder(4);
    await request(app).delete(`${API}/products/${widget.id}`).set(bearer(admin.token));

    expect((await cancel(admin.token, order.id)).status).toBe(200);
    expect(await stockOf()).toBe(10);
  });

  it("restores every product in a multi-item order", async () => {
    const gadget = await apiCreateProduct(admin.token, { sku: "GD-1", name: "Gadget", initialStock: 5 });
    const order = await apiCreateOrder(admin.token, [orderLine(widget, 3), orderLine(gadget, 2)]);
    expect(await stockOf(widget.id)).toBe(7);
    expect(await stockOf(gadget.id)).toBe(3);

    await cancel(admin.token, order.id);
    expect(await stockOf(widget.id)).toBe(10);
    expect(await stockOf(gadget.id)).toBe(5);
    expect(await StockMovement.countDocuments({ type: "cancellation_restore" })).toBe(2);
  });

  it("keeps the ledger equal to the stock across create and cancel", async () => {
    const order = await newOrder(4);
    await cancel(admin.token, order.id);

    const movements = await StockMovement.find({ productId: widget.id }).sort({ _id: 1 }).lean();
    expect(movements.map((m) => m.type)).toEqual(["restock", "sale", "cancellation_restore"]);
    const total = movements.reduce((sum, m) => sum + m.quantityDelta, 0);
    expect(total).toBe(await stockOf());
  });
});