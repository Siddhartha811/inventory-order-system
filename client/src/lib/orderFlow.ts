import type { OrderStatus } from "../types/order";

export type Advance = "confirmed" | "shipped" | "delivered";

export const NEXT_STATUS: Partial<Record<OrderStatus, Advance>> = {
  pending: "confirmed",
  confirmed: "shipped",
  shipped: "delivered",
};

export const ACTION_LABEL: Record<Advance, string> = {
  confirmed: "Confirm order",
  shipped: "Mark as shipped",
  delivered: "Mark as delivered",
};

export const CANCELLABLE: OrderStatus[] = ["pending", "confirmed"];