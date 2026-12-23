import { Product } from "../models/Product";
import { StockMovement } from "../models/StockMovement";
import { ReconciliationQuery } from "../schemas/reconciliation.schemas";

interface ReconciliationRow {
  productId: string;
  sku: string;
  name: string;
  isActive: boolean;
  stock: number;
  ledgerTotal: number;
  movements: number;
  drift: number;
}

export async function getStockReconciliation(q: ReconciliationQuery) {
  const rows = await Product.aggregate<ReconciliationRow>([
    {
      // Sum each product's ledger inside the lookup, so movements are never loaded into memory
      $lookup: {
        from: StockMovement.collection.name,
        localField: "_id",
        foreignField: "productId",
        pipeline: [{ $group: { _id: null, total: { $sum: "$quantityDelta" }, movements: { $sum: 1 } } }],
        as: "ledger",
      },
    },
    {
      $project: {
        _id: 0,
        productId: { $toString: "$_id" },
        sku: 1,
        name: 1,
        isActive: 1,
        stock: 1,
        ledgerTotal: { $ifNull: [{ $first: "$ledger.total" }, 0] },
        movements: { $ifNull: [{ $first: "$ledger.movements" }, 0] },
      },
    },
    { $addFields: { drift: { $subtract: ["$stock", "$ledgerTotal"] } } },
    { $addFields: { absDrift: { $abs: "$drift" } } },
    { $sort: { absDrift: -1, sku: 1 } },
    { $project: { absDrift: 0 } },
  ]);

  const withDrift = rows.filter((r) => r.drift !== 0);

  return {
    checkedAt: new Date().toISOString(),
    productsChecked: rows.length,
    productsWithDrift: withDrift.length,
    items: q.onlyDrift ? withDrift : rows,
  };
}