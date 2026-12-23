import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import request from "supertest";
import app from "../src/app";
import { Product } from "../src/models/Product";
import { clearDb, setupDb, teardownDb } from "./helpers/db";
import { loginAs } from "./helpers/auth";
import { apiCreateOrder, apiCreateProduct, bearer, orderLine } from "./helpers/catalog";

const API = "/api/v1";

type Item = {
  sku: string;
  isActive: boolean;
  stock: number;
  ledgerTotal: number;
  movements: number;
  drift: number;
};

let admin: Awaited<ReturnType<typeof loginAs>>;

beforeAll(setupDb);
beforeEach(async () => {
  await clearDb();
  admin = await loginAs("admin");
});
afterAll(teardownDb);

const report = (query = "") =>
  request(app).get(`${API}/reports/stock-reconciliation${query}`).set(bearer(admin.token));

describe("GET /reports/stock-reconciliation", () => {
  it("shows no drift after a realistic mix of operations", async () => {
    const a = await apiCreateProduct(admin.token, { sku: "RC-A", initialStock: 20 });
    const b = await apiCreateProduct(admin.token, { sku: "RC-B", initialStock: 8 });
    const order = await apiCreateOrder(admin.token, [orderLine(a, 5), orderLine(b, 2)]);
    await request(app)
      .post(`${API}/products/${b.id}/stock-adjustments`)
      .set(bearer(admin.token))
      .send({ type: "adjustment", quantityDelta: -1, note: "Damaged" });
    await request(app)
      .post(`${API}/orders/${order.id}/cancel`)
      .set(bearer(admin.token))
      .send({ reason: "Customer changed their mind" });

    const res = await report();
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ productsChecked: 2, productsWithDrift: 0 });
    expect(typeof res.body.data.checkedAt).toBe("string");

    const items = res.body.data.items as Item[];
    expect(items.every((i) => i.drift === 0 && i.stock === i.ledgerTotal)).toBe(true);
    // initial stock, sale, restore
    expect(items.find((i) => i.sku === "RC-A")).toMatchObject({ stock: 20, ledgerTotal: 20, movements: 3 });
    // initial stock, sale, restore, manual adjustment
    expect(items.find((i) => i.sku === "RC-B")).toMatchObject({ stock: 7, ledgerTotal: 7, movements: 4 });
  });

  it("detects drift in both directions and sorts the worst first", async () => {
    const a = await apiCreateProduct(admin.token, { sku: "RC-A", initialStock: 10 });
    const b = await apiCreateProduct(admin.token, { sku: "RC-B", initialStock: 10 });
    await apiCreateProduct(admin.token, { sku: "RC-C", initialStock: 10 });

    // simulate stock being changed behind the ledger's back
    await Product.updateOne({ _id: a.id }, { $inc: { stock: 3 } });
    await Product.updateOne({ _id: b.id }, { $inc: { stock: -5 } });

    const res = await report();
    expect(res.body.data).toMatchObject({ productsChecked: 3, productsWithDrift: 2 });
    const items = res.body.data.items as Item[];
    expect(items.map((i) => [i.sku, i.drift])).toEqual([
      ["RC-B", -5],
      ["RC-A", 3],
      ["RC-C", 0],
    ]);
  });

  it("can return only the products that drifted", async () => {
    const a = await apiCreateProduct(admin.token, { sku: "RC-A", initialStock: 10 });
    await apiCreateProduct(admin.token, { sku: "RC-B", initialStock: 10 });
    await Product.updateOne({ _id: a.id }, { $inc: { stock: 2 } });

    const res = await report("?onlyDrift=true");
    expect(res.body.data.productsChecked).toBe(2);
    expect(res.body.data.productsWithDrift).toBe(1);
    expect((res.body.data.items as Item[]).map((i) => i.sku)).toEqual(["RC-A"]);
  });

  it("flags a product that has stock but no ledger at all", async () => {
    await Product.create({ sku: "LEGACY-1", name: "Legacy", pricePaise: 100, stock: 5 });

    const res = await report();
    expect((res.body.data.items as Item[])[0]).toMatchObject({
      sku: "LEGACY-1",
      stock: 5,
      ledgerTotal: 0,
      movements: 0,
      drift: 5,
    });
  });

  it("includes archived products", async () => {
    const p = await apiCreateProduct(admin.token, { sku: "RC-OLD", initialStock: 4 });
    await request(app).delete(`${API}/products/${p.id}`).set(bearer(admin.token));

    const res = await report();
    const item = (res.body.data.items as Item[]).find((i) => i.sku === "RC-OLD");
    expect(item).toMatchObject({ isActive: false, drift: 0 });
  });

  it("rejects a bad query", async () => {
    const res = await report("?onlyDrift=maybe");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});