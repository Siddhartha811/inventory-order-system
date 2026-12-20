import { z } from "zod";
import { objectIdString, paginationShape } from "./common.schemas";

export const listAuditLogsQuerySchema = z.object({
  ...paginationShape,
  entityType: z.string().trim().min(1).optional(),
  entityId: objectIdString.optional(),
  actorId: objectIdString.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;