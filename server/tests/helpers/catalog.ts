import request from "supertest";
import app from "../../src/app";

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