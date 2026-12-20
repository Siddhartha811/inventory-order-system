import Badge, { type Tone } from "./Badge";
import type { OrderStatus } from "../types/order";

const TONE: Record<OrderStatus, Tone> = {
  pending: "amber",
  confirmed: "blue",
  shipped: "indigo",
  delivered: "green",
  cancelled: "red",
};

export default function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge tone={TONE[status]}>
      <span className="capitalize">{status}</span>
    </Badge>
  );
}