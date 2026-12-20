import { z } from "zod";
import { paginationShape } from "./common.schemas";

export const stockAdjustmentSchema = z
  .object({
    type: z.enum(["restock", "adjustment"]),
    quantityDelta: z.number().int().refine((v) => v !== 0, "quantityDelta cannot be 0"),
    note: z.string().trim().min(3).max(300).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === "restock" && v.quantityDelta < 0) {
      ctx.addIssue({ code: "custom", path: ["quantityDelta"], message: "Restock quantity must be positive" });
    }
    if (v.type === "adjustment" && !v.note) {
      ctx.addIssue({ code: "custom", path: ["note"], message: "A note is required for adjustments" });
    }
  });

export const listMovementsQuerySchema = z.object({ ...paginationShape });

export type StockAdjustmentInput = z.infer<typeof stockAdjustmentSchema>;
export type ListMovementsQuery = z.infer<typeof listMovementsQuerySchema>;