import request from "supertest";
import app from "../../src/app";
import { randomUUID } from "crypto";

export interface ProductDto {
  id: string;
  sku: string;
  name: string;
  description: string;
  pricePaise: number;
  stock: number;
  reorderLevel: number;
  isActive: boolean;
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export async function apiCreateProduct(
  token: string,
  overrides: Partial<{
    sku: string;
    name: string;
    description: string;
    pricePaise: number;
    initialStock: number;
    reorderLevel: number;
  }> = {}
) {
  const n = Math.random().toString(36).slice(2, 8).toUpperCase();
  const res = await request(app)
    .post("/api/v1/products")
    .set(bearer(token))
    .send({
      sku: `SKU-${n}`,
      name: `Product ${n}`,
      pricePaise: 10000,
      initialStock: 10,
      reorderLevel: 2,
      ...overrides,
    });
  if (res.status !== 201) throw new Error(`Product setup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as ProductDto;
}
export interface OrderDto {
  id: string;
  orderNumber: string;
  status: string;
  totalPaise: number;
  customerName: string;
  customerEmail: string;
  items: {
    productId: string;
    sku: string;
    name: string;
    unitPricePaise: number;
    quantity: number;
    lineTotalPaise: number;
  }[];
  statusHistory: { from?: string; to: string; changedBy: string; at: string; reason?: string }[];
}

export const newKey = () => `test-${randomUUID()}`;

export const orderLine = (p: { id: string }, quantity: number) => ({ productId: p.id, quantity });

type OrderOpts = { key?: string; customerName?: string; customerEmail?: string };

export function placeOrder(
  token: string,
  items: { productId: string; quantity: number }[],
  opts: OrderOpts = {}
) {
  return request(app)
    .post("/api/v1/orders")
    .set(bearer(token))
    .set("Idempotency-Key", opts.key ?? newKey())
    .send({
      customerName: opts.customerName ?? "Test Customer",
      customerEmail: opts.customerEmail ?? "customer@test.dev",
      items,
    });
}

export async function apiCreateOrder(
  token: string,
  items: { productId: string; quantity: number }[],
  opts: OrderOpts = {}
) {
  const res = await placeOrder(token, items, opts);
  if (res.status !== 201) throw new Error(`Order setup failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data as OrderDto;
}