import { api } from "./client";
import type { ApiSuccess } from "../types/api";
import type { OrderStatus } from "../types/order";

export interface SalesRow {
  period: string;
  orders: number;
  revenuePaise: number;
  itemsSold: number;
  avgOrderValuePaise: number;
}

export interface SalesSummary {
  groupBy: "day" | "month";
  timezone: string;
  totals: { orders: number; revenuePaise: number; itemsSold: number };
  series: SalesRow[];
}

export interface TopProduct {
  productId: string;
  sku: string;
  name: string;
  unitsSold: number;
  revenuePaise: number;
  orders: number;
}

export interface StatusCount {
  status: OrderStatus;
  count: number;
  totalPaise: number;
}

export interface LowStockRow {
  productId: string;
  sku: string;
  name: string;
  stock: number;
  reorderLevel: number;
  shortfall: number;
}

export interface Valuation {
  products: number;
  totalUnits: number;
  totalValuePaise: number;
}

const get = async <T>(url: string, params?: object) => {
  const { data } = await api.get<ApiSuccess<T>>(url, { params });
  return data.data;
};

export const getSalesSummary = (params: { from?: string; groupBy?: "day" | "month" }) =>
  get<SalesSummary>("/reports/sales-summary", params);
export const getTopProducts = (params: { from?: string; limit?: number }) =>
  get<TopProduct[]>("/reports/top-products", params);
export const getOrdersByStatus = (params: { from?: string }) =>
  get<StatusCount[]>("/reports/orders-by-status", params);
export const getLowStock = () => get<LowStockRow[]>("/reports/low-stock");
export const getValuation = () => get<Valuation>("/reports/inventory-valuation");
export interface ReconciliationItem {
  productId: string;
  sku: string;
  name: string;
  isActive: boolean;
  stock: number;
  ledgerTotal: number;
  movements: number;
  drift: number;
}

export interface Reconciliation {
  checkedAt: string;
  productsChecked: number;
  productsWithDrift: number;
  items: ReconciliationItem[];
}

export const getReconciliation = () =>
  get<Reconciliation>("/reports/stock-reconciliation", { onlyDrift: true });
