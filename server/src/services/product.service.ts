import mongoose, { HydratedDocument } from "mongoose";
import { Product, IProduct } from "../models/Product";
import { StockMovement } from "../models/StockMovement";
import { AppError } from "../utils/AppError";
import { Actor, recordAudit } from "./audit.service";
import { CreateProductInput, UpdateProductInput, ListProductsQuery } from "../schemas/product.schemas";

type ProductDoc = HydratedDocument<IProduct>;

const snapshot = (p: ProductDoc) => ({
  sku: p.sku,
  name: p.name,
  description: p.description,
  pricePaise: p.pricePaise,
  stock: p.stock,
  reorderLevel: p.reorderLevel,
  isActive: p.isActive,
});

const toDto = (p: ProductDoc) => ({
  id: p._id.toString(),
  ...snapshot(p),
  createdAt: p.get("createdAt") as Date,
  updatedAt: p.get("updatedAt") as Date,
});

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export async function createProduct(input: CreateProductInput, actor: Actor) {
  if (await Product.exists({ sku: input.sku })) {
    throw new AppError(409, "DUPLICATE_SKU", `SKU ${input.sku} already exists`);
  }

  return mongoose.connection.transaction(async (session) => {
    const [product] = await Product.create(
      [
        {
          sku: input.sku,
          name: input.name,
          description: input.description ?? "",
          pricePaise: input.pricePaise,
          stock: input.initialStock,
          reorderLevel: input.reorderLevel,
        },
      ],
      { session }
    );

    if (product.stock > 0) {
      await StockMovement.create(
        [
          {
            productId: product._id,
            type: "restock",
            quantityDelta: product.stock,
            stockAfter: product.stock,
            performedBy: actor.id,
            note: "Initial stock",
          },
        ],
        { session }
      );
    }

    await recordAudit({
      session,
      actor,
      action: "PRODUCT_CREATED",
      entityType: "Product",
      entityId: product._id,
      before: null,
      after: snapshot(product),
    });

    return toDto(product);
  });
}

export async function updateProduct(id: string, input: UpdateProductInput, actor: Actor) {
  return mongoose.connection.transaction(async (session) => {
    const product = await Product.findById(id).session(session);
    if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");

    const before = snapshot(product);
    product.set(input);
    await product.save({ session });

    await recordAudit({
      session,
      actor,
      action: "PRODUCT_UPDATED",
      entityType: "Product",
      entityId: product._id,
      before,
      after: snapshot(product),
    });

    return toDto(product);
  });
}

export async function archiveProduct(id: string, actor: Actor) {
  return mongoose.connection.transaction(async (session) => {
    const product = await Product.findById(id).session(session);
    if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
    if (!product.isActive) return toDto(product);

    const before = snapshot(product);
    product.isActive = false;
    await product.save({ session });

    await recordAudit({
      session,
      actor,
      action: "PRODUCT_ARCHIVED",
      entityType: "Product",
      entityId: product._id,
      before,
      after: snapshot(product),
    });

    return toDto(product);
  });
}

export async function getProduct(id: string) {
  const product = await Product.findById(id);
  if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
  return toDto(product);
}

export async function listProducts(q: ListProductsQuery) {
  const filter: Record<string, unknown> = {};
  if (q.isActive !== undefined) filter.isActive = q.isActive;
  if (q.lowStock) filter.$expr = { $lte: ["$stock", "$reorderLevel"] };
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), "i");
    filter.$or = [{ name: rx }, { sku: rx }];
  }

  const [items, total] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    Product.countDocuments(filter),
  ]);

  return { items: items.map(toDto), meta: { page: q.page, limit: q.limit, total } };
}