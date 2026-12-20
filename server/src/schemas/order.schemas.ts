import { z } from "zod";
import { ORDER_STATUSES } from "../constants";
import { objectIdString, paginationShape } from "./common.schemas";

const orderItemSchema = z.object({
  productId: objectIdString.transform((s) => s.toLowerCase()),
  quantity: z.number().int().min(1).max(10000),
});
export const updateStatusSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  reason: z.string().trim().min(3).max(300).optional(),
});

export const cancelOrderSchema = z.object({
  reason: z.string().trim().min(3).max(300),
});

export const createOrderSchema = z
  .object({
    customerName: z.string().trim().min(2).max(120),
    customerEmail: z.string().trim().toLowerCase().email(),
    items: z.array(orderItemSchema).min(1).max(100),
  })
  .superRefine((v, ctx) => {
    const ids = v.items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) {
      ctx.addIssue({ code: "custom", path: ["items"], message: "Duplicate productId in items" });
    }
  });

export const listOrdersQuerySchema = z.object({
  ...paginationShape,
  status: z.enum(ORDER_STATUSES).optional(),
  customerEmail: z.string().trim().toLowerCase().email().optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;