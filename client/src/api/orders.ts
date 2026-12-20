import { api } from "./client";
import type { ApiSuccess, PageMeta } from "../types/api";
import type { Order, OrderStatus } from "../types/order";

export interface ListOrdersParams {
  page: number;
  limit: number;
  status?: OrderStatus;
  customerEmail?: string;
  from?: string;
  to?: string;
}

export interface CreateOrderInput {
  customerName: string;
  customerEmail: string;
  items: { productId: string; quantity: number }[];
}

export async function listOrders(params: ListOrdersParams) {
  const { data } = await api.get<ApiSuccess<Order[]>>("/orders", { params });
  return { items: data.data, meta: data.meta as PageMeta };
}

export async function createOrder(input: CreateOrderInput, idempotencyKey: string) {
  const res = await api.post<ApiSuccess<Order>>("/orders", input, {
    headers: { "Idempotency-Key": idempotencyKey },
  });
  return { order: res.data.data, replayed: res.headers["idempotent-replay"] === "true" };
}