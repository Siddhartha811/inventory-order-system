import mongoose from "mongoose";
import { Product } from "../models/Product";
import { StockMovement } from "../models/StockMovement";
import { AppError } from "../utils/AppError";
import { Actor, recordAudit } from "./audit.service";
import { StockAdjustmentInput, ListMovementsQuery } from "../schemas/inventory.schemas";

export async function adjustStock(productId: string, input: StockAdjustmentInput, actor: Actor) {
  return mongoose.connection.transaction(async (session) => {
    // Atomic check-and-update: for a negative delta the filter requires enough stock,
    // so two concurrent requests can never push stock below zero.
    const previous = await Product.findOneAndUpdate(
      { _id: productId, stock: { $gte: Math.max(0, -input.quantityDelta) } },
      { $inc: { stock: input.quantityDelta } },
      { returnDocument: "before", session }
    );

    if (!previous) {
      if (!(await Product.exists({ _id: productId }).session(session))) {
        throw new AppError(404, "NOT_FOUND", "Product not found");
      }
      throw new AppError(409, "INSUFFICIENT_STOCK", "Adjustment would make stock negative");
    }

    const stockAfter = previous.stock + input.quantityDelta;

    const [movement] = await StockMovement.create(
      [
        {
          productId: previous._id,
          type: input.type,
          quantityDelta: input.quantityDelta,
          stockAfter,
          performedBy: actor.id,
          note: input.note,
        },
      ],
      { session }
    );

    await recordAudit({
      session,
      actor,
      action: "STOCK_ADJUSTED",
      entityType: "Product",
      entityId: previous._id,
      before: { stock: previous.stock },
      after: { stock: stockAfter },
    });

    return {
      movementId: movement._id.toString(),
      productId: previous._id.toString(),
      stockBefore: previous.stock,
      stockAfter,
    };
  });
}

export async function listMovements(productId: string, q: ListMovementsQuery) {
  if (!(await Product.exists({ _id: productId }))) {
    throw new AppError(404, "NOT_FOUND", "Product not found");
  }

  const filter = { productId };
  const [items, total] = await Promise.all([
    StockMovement.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    StockMovement.countDocuments(filter),
  ]);

  return {
    items: items.map((m) => ({
      id: m._id.toString(),
      type: m.type,
      quantityDelta: m.quantityDelta,
      stockAfter: m.stockAfter,
      orderId: m.orderId?.toString(),
      performedBy: m.performedBy.toString(),
      note: m.note,
      createdAt: m.get("createdAt") as Date,
    })),
    meta: { page: q.page, limit: q.limit, total },
  };
}