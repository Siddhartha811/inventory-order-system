import { z } from "zod";

export const objectIdString = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

export const paginationShape = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};