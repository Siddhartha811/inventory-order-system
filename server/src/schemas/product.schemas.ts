import { z } from "zod";

export const idParamSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id"),
});

export const createProductSchema = z.object({
  sku: z.string().trim().toUpperCase().min(2).max(40).regex(/^[A-Z0-9_-]+$/, "SKU may contain letters, digits, - and _"),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(1000).optional(),
  pricePaise: z.number().int().min(0),
  initialStock: z.number().int().min(0).default(0),
  reorderLevel: z.number().int().min(0).default(0),
});

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000),
    pricePaise: z.number().int().min(0),
    reorderLevel: z.number().int().min(0),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Provide at least one field to update" });

export const listProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).optional(),
  isActive: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
  lowStock: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;