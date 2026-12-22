import { randomBytes } from "crypto";
import mongoose, { ClientSession, HydratedDocument, Types } from "mongoose";
import { ORDER_TRANSITIONS, OrderStatus } from "../constants";
import { Product } from "../models/Product";
import { Order, IOrder } from "../models/Order";
import { StockMovement } from "../models/StockMovement";
import { IdempotencyKey } from "../models/IdempotencyKey";
import { AppError } from "../utils/AppError";
import { hashToken as sha256 } from "../utils/tokens";
import { Actor, recordAudit } from "./audit.service";
import { CreateOrderInput, ListOrdersQuery } from "../schemas/order.schemas";

const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

type OrderDoc = HydratedDocument<IOrder>;

export const toOrderDto = (o: OrderDoc) => ({
  id: o._id.toString(),
  orderNumber: o.orderNumber,
  customerName: o.customerName,
  customerEmail: o.customerEmail,
  items: o.items.map((i) => ({
    productId: i.productId.toString(),
    sku: i.sku,
    name: i.name,
    unitPricePaise: i.unitPricePaise,
    quantity: i.quantity,
    lineTotalPaise: i.lineTotalPaise,
  })),
  totalPaise: o.totalPaise,
  status: o.status,
  statusHistory: o.statusHistory.map((h) => ({
    from: h.from,
    to: h.to,
    changedBy: h.changedBy.toString(),
    at: h.at,
    reason: h.reason,
  })),
  createdBy: o.createdBy.toString(),
  createdAt: o.get("createdAt") as Date,
});

const newOrderNumber = () => {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  return `ORD-${day}-${randomBytes(4).toString("hex").toUpperCase()}`;
};

async function stockFailure(productId: string, session: ClientSession) {
  const p = await Product.findById(productId).session(session);
  if (!p) return new AppError(404, "PRODUCT_NOT_FOUND", `Product ${productId} not found`);
  if (!p.isActive) return new AppError(409, "PRODUCT_INACTIVE", `Product ${p.sku} is not available`);
  return new AppError(409, "INSUFFICIENT_STOCK", `Insufficient stock for ${p.sku}`, {
    productId,
    sku: p.sku,
    available: p.stock,
  });
}

interface CreateOrderResult {
  replay: boolean;
  status: number;
  body: unknown;
}

export async function createOrder(
  input: CreateOrderInput,
  key: string,
  actor: Actor
): Promise<CreateOrderResult> {
  const sortedItems = [...input.items].sort((a, b) => a.productId.localeCompare(b.productId));
  const requestHash = sha256(
    JSON.stringify({
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      items: sortedItems,
    })
  );

  return mongoose.connection.transaction(async (session) => {
    // 1. Idempotency: has this user already used this key?
    const existing = await IdempotencyKey.findOne({ userId: actor.id, key }).session(session);
    if (existing) {
      if (existing.requestHash !== requestHash) {
        throw new AppError(422, "IDEMPOTENCY_KEY_REUSED", "This Idempotency-Key was used with a different request");
      }
      return { replay: true, status: existing.responseStatus ?? 201, body: existing.responseBody as unknown };
    }

    // 2. Atomically take stock for each item and snapshot product data
    const orderId = new Types.ObjectId();
    const items = [];
    const movements = [];

    for (const item of sortedItems) {
      const previous = await Product.findOneAndUpdate(
        { _id: item.productId, isActive: true, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } },
        { returnDocument: "before", session }
      );
      if (!previous) throw await stockFailure(item.productId, session);

      items.push({
        productId: previous._id,
        sku: previous.sku,
        name: previous.name,
        unitPricePaise: previous.pricePaise,
        quantity: item.quantity,
        lineTotalPaise: previous.pricePaise * item.quantity,
      });
      movements.push({
        productId: previous._id,
        type: "sale" as const,
        quantityDelta: -item.quantity,
        stockAfter: previous.stock - item.quantity,
        orderId,
        performedBy: actor.id,
      });
    }

    // 3. Order (totals are always computed server-side)
    const totalPaise = items.reduce((sum, i) => sum + i.lineTotalPaise, 0);
    const [order] = await Order.create(
      [
        {
          _id: orderId,
          orderNumber: newOrderNumber(),
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          items,
          totalPaise,
          status: "pending",
          statusHistory: [{ to: "pending", changedBy: actor.id }],
          createdBy: actor.id,
          idempotencyKey: key,
        },
      ],
      { session }
    );

    // 4. Ledger rows, 5. audit log
    await StockMovement.create(movements, { session, ordered: true });
    await recordAudit({
      session,
      actor,
      action: "ORDER_CREATED",
      entityType: "Order",
      entityId: order._id,
      before: null,
      after: {
        orderNumber: order.orderNumber,
        status: order.status,
        totalPaise,
        items: items.map((i) => ({ productId: i.productId.toString(), sku: i.sku, quantity: i.quantity })),
      },
    });

    // 6. Store the response so retries get the same answer
    const body = toOrderDto(order);
    await IdempotencyKey.create(
      [
        {
          key,
          userId: actor.id,
          endpoint: "POST /orders",
          requestHash,
          status: "completed",
          responseStatus: 201,
          responseBody: body,
          orderId: order._id,
          expiresAt: new Date(Date.now() + IDEMPOTENCY_TTL_MS),
        },
      ],
      { session }
    );

    return { replay: false, status: 201, body };
  });
}

export async function getOrder(id: string) {
  const order = await Order.findById(id);
  if (!order) throw new AppError(404, "NOT_FOUND", "Order not found");
  return toOrderDto(order);
}

export async function listOrders(q: ListOrdersQuery) {
  const filter: Record<string, unknown> = {};
  if (q.status) filter.status = q.status;
  if (q.customerEmail) filter.customerEmail = q.customerEmail;
  if (q.from || q.to) {
    filter.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  }

  const [items, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit),
    Order.countDocuments(filter),
  ]);

  return { items: items.map(toOrderDto), meta: { page: q.page, limit: q.limit, total } };
}

export async function updateOrderStatus(
  id: string,
  to: OrderStatus,
  reason: string | undefined,
  actor: Actor
) {
  if (to === "cancelled") {
    throw new AppError(400, "USE_CANCEL_ENDPOINT", "Use POST /orders/:id/cancel to cancel an order");
  }

  return mongoose.connection.transaction(async (session) => {
    const order = await Order.findById(id).session(session);
    if (!order) throw new AppError(404, "NOT_FOUND", "Order not found");

    const from = order.status as OrderStatus;
    const allowed = ORDER_TRANSITIONS[from];
    if (!allowed.includes(to)) {
      throw new AppError(409, "INVALID_STATUS_TRANSITION", `Cannot move order from ${from} to ${to}`, {
        from,
        to,
        allowed,
      });
    }
    if (actor.role === "staff" && to === "delivered") {
      throw new AppError(403, "FORBIDDEN", "Staff cannot mark orders as delivered");
    }

    order.status = to;
    order.statusHistory.push({
      from,
      to,
      changedBy: new Types.ObjectId(actor.id),
      at: new Date(),
      reason,
    });
    await order.save({ session });

    await recordAudit({
      session,
      actor,
      action: "ORDER_STATUS_CHANGED",
      entityType: "Order",
      entityId: order._id,
      before: { status: from },
      after: { status: to },
    });

    return toOrderDto(order);
  });
}

export async function cancelOrder(id: string, reason: string, actor: Actor) {
  return mongoose.connection.transaction(async (session) => {
    const order = await Order.findById(id).session(session);
    if (!order) throw new AppError(404, "NOT_FOUND", "Order not found");

    const from = order.status as OrderStatus;
    if (!ORDER_TRANSITIONS[from].includes("cancelled")) {
      throw new AppError(409, "INVALID_STATUS_TRANSITION", `An order in status ${from} cannot be cancelled`, {
        from,
        to: "cancelled",
      });
    }

    const movements = [];
    for (const item of order.items) {
      const product = await Product.findOneAndUpdate(
        { _id: item.productId },
        { $inc: { stock: item.quantity } },
        { returnDocument: "after", session }
      );
      if (!product) {
        throw new AppError(500, "DATA_INTEGRITY_ERROR", `Product ${item.productId} missing for order ${order.orderNumber}`);
      }
      movements.push({
        productId: product._id,
        type: "cancellation_restore" as const,
        quantityDelta: item.quantity,
        stockAfter: product.stock,
        orderId: order._id,
        performedBy: actor.id,
        note: `Cancelled ${order.orderNumber}`,
      });
    }

    order.status = "cancelled";
    order.statusHistory.push({
      from,
      to: "cancelled",
      changedBy: new Types.ObjectId(actor.id),
      at: new Date(),
      reason,
    });
    await order.save({ session });
    await StockMovement.create(movements, { session, ordered: true });

    await recordAudit({
      session,
      actor,
      action: "ORDER_CANCELLED",
      entityType: "Order",
      entityId: order._id,
      before: { status: from },
      after: {
        status: "cancelled",
        cancelReason: reason,
        restoredItems: order.items.map((i) => ({ productId: i.productId.toString(), quantity: i.quantity })),
      },
    });

    return toOrderDto(order);
  });
}