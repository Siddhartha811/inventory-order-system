import { Schema, model, InferSchemaType } from "mongoose";

const productSchema = new Schema(
  {
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true, immutable: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true, default: "" },
    pricePaise: { type: Number, required: true, min: 0, validate: Number.isInteger },
    stock: { type: Number, required: true, min: 0, default: 0, validate: Number.isInteger },
    reorderLevel: { type: Number, min: 0, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

productSchema.index({ name: "text", sku: "text" });

export type IProduct = InferSchemaType<typeof productSchema>;
export const Product = model("Product", productSchema);