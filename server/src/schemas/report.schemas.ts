import { z } from "zod";

const range = {
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
};

const validRange = (v: { from?: Date; to?: Date }) => !v.from || !v.to || v.from <= v.to;
const rangeError = { message: "from must not be after to", path: ["from"] };

export const rangeQuerySchema = z.object({ ...range }).refine(validRange, rangeError);

export const salesSummaryQuerySchema = z
  .object({ ...range, groupBy: z.enum(["day", "month"]).default("day") })
  .refine(validRange, rangeError);

export const topProductsQuerySchema = z
  .object({ ...range, limit: z.coerce.number().int().min(1).max(50).default(10) })
  .refine(validRange, rangeError);

export type RangeQuery = z.infer<typeof rangeQuerySchema>;
export type SalesSummaryQuery = z.infer<typeof salesSummaryQuerySchema>;
export type TopProductsQuery = z.infer<typeof topProductsQuerySchema>;