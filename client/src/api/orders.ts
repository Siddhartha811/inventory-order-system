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

export async function getOrder(id: string) {
  const { data } = await api.get<ApiSuccess<Order>>(`/orders/${id}`);
  return data.data;
}

export async function updateOrderStatus(id: string, status: OrderStatus, reason?: string) {
  const { data } = await api.patch<ApiSuccess<Order>>(`/orders/${id}/status`, { status, reason });
  return data.data;
}

export async function cancelOrder(id: string, reason: string) {
  const { data } = await api.post<ApiSuccess<Order>>(`/orders/${id}/cancel`, { reason });
  return data.data;
}
