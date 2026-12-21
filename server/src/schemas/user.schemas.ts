import { z } from "zod";
import { ROLES } from "../constants";
import { paginationShape } from "./common.schemas";

export const listUsersQuerySchema = z.object({
  ...paginationShape,
  search: z.string().trim().min(1).optional(),
  role: z.enum(ROLES).optional(),
  isActive: z.enum(["true", "false"]).transform((v) => v === "true").optional(),
});

export const updateUserSchema = z
  .object({
    role: z.enum(ROLES),
    isActive: z.boolean(),
  })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Provide at least one field to update" });

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;