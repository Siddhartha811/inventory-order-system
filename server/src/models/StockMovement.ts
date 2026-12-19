import { Schema, model, InferSchemaType } from "mongoose";
import { STOCK_MOVEMENT_TYPES } from "../constants";

const stockMovementSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    type: { type: String, enum: STOCK_MOVEMENT_TYPES, required: true },
    quantityDelta: { type: Number, required: true, validate: Number.isInteger },
    stockAfter: { type: Number, required: true, min: 0 },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    performedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    note: { type: String, trim: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMovementSchema.index({ productId: 1, createdAt: -1 });

export type IStockMovement = InferSchemaType<typeof stockMovementSchema>;
export const StockMovement = model("StockMovement", stockMovementSchema);