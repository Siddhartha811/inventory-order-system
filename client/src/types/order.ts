export const ORDER_STATUSES = ["pending", "confirmed", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export interface OrderItem {
  productId: string;
  sku: string;
  name: string;
  unitPricePaise: number;
  quantity: number;
  lineTotalPaise: number;
}

export interface StatusHistoryEntry {
  from?: OrderStatus;
  to: OrderStatus;
  changedBy: string;
  at: string;
  reason?: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  items: OrderItem[];
  totalPaise: number;
  status: OrderStatus;
  statusHistory: StatusHistoryEntry[];
  createdBy: string;
  createdAt: string;
}