import { ORDER_STATUSES } from "../constants";
import { Order } from "../models/Order";
import { Product } from "../models/Product";
import { RangeQuery, SalesSummaryQuery, TopProductsQuery } from "../schemas/report.schemas";

const REPORT_TZ = "Asia/Kolkata";

const dateMatch = (from?: Date, to?: Date) => {
  const createdAt = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  return Object.keys(createdAt).length ? { createdAt } : {};
};

export async function salesSummary(q: SalesSummaryQuery) {
  const series = await Order.aggregate<{
    period: string;
    orders: number;
    revenuePaise: number;
    itemsSold: number;
    avgOrderValuePaise: number;
  }>([
    { $match: { status: { $ne: "cancelled" }, ...dateMatch(q.from, q.to) } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: q.groupBy === "month" ? "%Y-%m" : "%Y-%m-%d",
            date: "$createdAt",
            timezone: REPORT_TZ,
          },
        },
        orders: { $sum: 1 },
        revenuePaise: { $sum: "$totalPaise" },
        itemsSold: { $sum: { $sum: "$items.quantity" } },
      },
    },
    { $sort: { _id: 1 } },
    {
      $project: {
        _id: 0,
        period: "$_id",
        orders: 1,
        revenuePaise: 1,
        itemsSold: 1,
        avgOrderValuePaise: { $round: [{ $divide: ["$revenuePaise", "$orders"] }, 0] },
      },
    },
  ]);

  const totals = series.reduce(
    (t, r) => ({
      orders: t.orders + r.orders,
      revenuePaise: t.revenuePaise + r.revenuePaise,
      itemsSold: t.itemsSold + r.itemsSold,
    }),
    { orders: 0, revenuePaise: 0, itemsSold: 0 }
  );

  return { groupBy: q.groupBy, timezone: REPORT_TZ, totals, series };
}

export async function topProducts(q: TopProductsQuery) {
  return Order.aggregate([
    { $match: { status: { $ne: "cancelled" }, ...dateMatch(q.from, q.to) } },
    { $unwind: "$items" },
    {
      $group: {
        _id: "$items.productId",
        sku: { $first: "$items.sku" },
        name: { $first: "$items.name" },
        unitsSold: { $sum: "$items.quantity" },
        revenuePaise: { $sum: "$items.lineTotalPaise" },
        orders: { $sum: 1 },
      },
    },
    { $sort: { unitsSold: -1, revenuePaise: -1 } },
    { $limit: q.limit },
    {
      $project: {
        _id: 0,
        productId: { $toString: "$_id" },
        sku: 1,
        name: 1,
        unitsSold: 1,
        revenuePaise: 1,
        orders: 1,
      },
    },
  ]);
}

export async function ordersByStatus(q: RangeQuery) {
  const rows = await Order.aggregate<{ status: string; count: number; totalPaise: number }>([
    { $match: dateMatch(q.from, q.to) },
    { $group: { _id: "$status", count: { $sum: 1 }, totalPaise: { $sum: "$totalPaise" } } },
    { $project: { _id: 0, status: "$_id", count: 1, totalPaise: 1 } },
  ]);

  // Include statuses with zero orders so clients always get all five
  return ORDER_STATUSES.map(
    (status) => rows.find((r) => r.status === status) ?? { status, count: 0, totalPaise: 0 }
  );
}

export async function lowStock() {
  return Product.aggregate([
    { $match: { isActive: true, $expr: { $lte: ["$stock", "$reorderLevel"] } } },
    {
      $project: {
        _id: 0,
        productId: { $toString: "$_id" },
        sku: 1,
        name: 1,
        stock: 1,
        reorderLevel: 1,
        shortfall: { $subtract: ["$reorderLevel", "$stock"] },
      },
    },
    { $sort: { shortfall: -1, stock: 1 } },
  ]);
}

export async function inventoryValuation() {
  const [row] = await Product.aggregate<{
    products: number;
    totalUnits: number;
    totalValuePaise: number;
  }>([
    { $match: { isActive: true } },
    {
      $group: {
        _id: null,
        products: { $sum: 1 },
        totalUnits: { $sum: "$stock" },
        totalValuePaise: { $sum: { $multiply: ["$stock", "$pricePaise"] } },
      },
    },
    { $project: { _id: 0 } },
  ]);

  return row ?? { products: 0, totalUnits: 0, totalValuePaise: 0 };
}