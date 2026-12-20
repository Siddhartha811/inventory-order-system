export interface Product {
  id: string;
  sku: string;
  name: string;
  description: string;
  pricePaise: number;
  stock: number;
  reorderLevel: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MovementType = "restock" | "sale" | "cancellation_restore" | "adjustment";

export interface StockMovement {
  id: string;
  type: MovementType;
  quantityDelta: number;
  stockAfter: number;
  orderId?: string;
  performedBy: string;
  note?: string;
  createdAt: string;
}