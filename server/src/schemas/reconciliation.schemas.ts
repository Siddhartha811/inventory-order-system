import { z } from "zod";

export const reconciliationQuerySchema = z.object({
  onlyDrift: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export type ReconciliationQuery = z.infer<typeof reconciliationQuerySchema>;