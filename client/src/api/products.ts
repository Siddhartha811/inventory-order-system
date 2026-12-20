import { api } from "./client";
import type { ApiSuccess, PageMeta } from "../types/api";
import type { Product } from "../types/product";

export interface ListProductsParams {
  page: number;
  limit: number;
  search?: string;
  isActive?: boolean;
  lowStock?: boolean;
}

export interface CreateProductInput {
  sku: string;
  name: string;
  description?: string;
  pricePaise: number;
  initialStock: number;
  reorderLevel: number;
}

export interface UpdateProductInput {
  name?: string;
  description?: string;
  pricePaise?: number;
  reorderLevel?: number;
}

export async function listProducts(params: ListProductsParams) {
  const { data } = await api.get<ApiSuccess<Product[]>>("/products", { params });
  return { items: data.data, meta: data.meta as PageMeta };
}

export async function createProduct(input: CreateProductInput) {
  const { data } = await api.post<ApiSuccess<Product>>("/products", input);
  return data.data;
}

export async function updateProduct(id: string, input: UpdateProductInput) {
  const { data } = await api.patch<ApiSuccess<Product>>(`/products/${id}`, input);
  return data.data;
}

export async function archiveProduct(id: string) {
  const { data } = await api.delete<ApiSuccess<Product>>(`/products/${id}`);
  return data.data;
}