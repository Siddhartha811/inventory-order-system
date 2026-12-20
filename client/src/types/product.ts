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