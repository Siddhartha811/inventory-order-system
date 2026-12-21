import type { Role } from "../types/api";
import type { Tone } from "../components/Badge";

export const ROLES = ["admin", "manager", "staff"] as const;

export const ROLE_INFO: Record<Role, { label: string; description: string; tone: Tone }> = {
  admin: { label: "Admin", description: "Full access, including user management.", tone: "indigo" },
  manager: {
    label: "Manager",
    description: "Products, stock, orders and cancellations, reports and audit logs.",
    tone: "blue",
  },
  staff: {
    label: "Staff",
    description: "View products and orders, create orders and move them up to shipped.",
    tone: "slate",
  },
};