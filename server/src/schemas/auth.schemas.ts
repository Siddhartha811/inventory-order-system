import { z } from "zod";
import { ROLES } from "../constants";

const email = z.string().trim().toLowerCase().email();

export const loginSchema = z.object({
  email,
  password: z.string().min(1),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email,
  password: z.string().min(8).max(72),
  role: z.enum(ROLES).default("staff"),
});