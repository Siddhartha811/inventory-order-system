import { api } from "./client";
import type { ApiSuccess, PageMeta } from "../types/api";
import type { StockMovement } from "../types/product";

export interface AdjustStockInput {
  type: "restock" | "adjustment";
  quantityDelta: number;
  note?: string;
}

export interface AdjustStockResult {
  movementId: string;
  productId: string;
  stockBefore: number;
  stockAfter: number;
}

export async function adjustStock(productId: string, input: AdjustStockInput) {
  const { data } = await api.post<ApiSuccess<AdjustStockResult>>(
    `/products/${productId}/stock-adjustments`,
    input
  );
  return data.data;
}

export async function listMovements(productId: string, params: { page: number; limit: number }) {
  const { data } = await api.get<ApiSuccess<StockMovement[]>>(`/products/${productId}/stock-movements`, {
    params,
  });
  return { items: data.data, meta: data.meta as PageMeta };
}