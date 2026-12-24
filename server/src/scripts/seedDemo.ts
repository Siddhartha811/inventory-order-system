import bcrypt from "bcryptjs";
import mongoose, { Types } from "mongoose";
import { connectDB, disconnectDB } from "../config/db";
import type { OrderStatus } from "../constants";
import { User } from "../models/User";
import { Product } from "../models/Product";
import { Order } from "../models/Order";
import { StockMovement } from "../models/StockMovement";
import { IdempotencyKey } from "../models/IdempotencyKey";
import { AuditLog } from "../models/AuditLog";
import { RefreshToken } from "../models/RefreshToken";
import { AppError } from "../utils/AppError";
import type { Actor } from "../services/audit.service";
import { registerUser } from "../services/auth.service";
import { archiveProduct, createProduct } from "../services/product.service";
import { adjustStock } from "../services/inventory.service";
import { cancelOrder, createOrder, updateOrderStatus } from "../services/order.service";
import { getStockReconciliation } from "../services/reconciliation.service";

const DEMO_PASSWORD = "Demo@12345";
const DAYS = 45;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

// Seeded random numbers: the same demo data every run
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2026);
const int = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T>(items: T[]): T => items[Math.floor(rand() * items.length)];

const CATALOG: [sku: string, name: string, pricePaise: number][] = [
  ["KB-MECH-01", "Mechanical Keyboard", 349900],
  ["KB-WL-02", "Wireless Keyboard", 129900],
  ["MS-WL-01", "Wireless Mouse", 79900],
  ["MS-GM-02", "Gaming Mouse", 249900],
  ["MN-24-01", '24" Full HD Monitor', 799900],
  ["MN-27-02", '27" QHD Monitor', 1499900],
  ["HD-NC-01", "Noise-Cancelling Headphones", 1299900],
  ["HD-BT-02", "Bluetooth Earbuds", 299900],
  ["WC-HD-01", "HD Webcam", 249900],
  ["MC-USB-01", "USB Condenser Microphone", 349900],
  ["HB-USBC-01", "USB-C Hub 7-in-1", 159900],
  ["CB-HDMI-01", "HDMI Cable 2m", 34900],
  ["CB-USBC-02", "USB-C Cable 1m", 19900],
  ["CH-65W-01", "65W GaN Charger", 199900],
  ["PB-20K-01", "20000 mAh Power Bank", 219900],
  ["SSD-512-01", "512 GB Portable SSD", 449900],
  ["SSD-1T-02", "1 TB Portable SSD", 799900],
  ["FD-64-01", "64 GB Pen Drive", 49900],
  ["LP-STD-01", "Aluminium Laptop Stand", 129900],
  ["DK-MAT-01", "Large Desk Mat", 99900],
  ["LT-LED-01", "LED Desk Lamp", 149900],
  ["CH-ERG-01", "Ergonomic Office Chair", 1099900],
  ["SP-BT-01", "Bluetooth Speaker", 349900],
  ["RT-AX-01", "Wi-Fi 6 Router", 449900],
];

const CUSTOMERS: [string, string][] = [
  ["Aarav Mehta", "aarav.mehta@example.com"],
  ["Diya Nair", "diya.nair@example.com"],
  ["Rohan Iyer", "rohan.iyer@example.com"],
  ["Ananya Rao", "ananya.rao@example.com"],
  ["Kabir Singh", "kabir.singh@example.com"],
  ["Isha Kapoor", "isha.kapoor@example.com"],
  ["Vihaan Joshi", "vihaan.joshi@example.com"],
  ["Meera Pillai", "meera.pillai@example.com"],
  ["Arjun Das", "arjun.das@example.com"],
  ["Saanvi Reddy", "saanvi.reddy@example.com"],
  ["Neil Fernandes", "neil.fernandes@example.com"],
  ["Tara Bose", "tara.bose@example.com"],
  ["Yash Malhotra", "yash.malhotra@example.com"],
  ["Riya Sethi", "riya.sethi@example.com"],
];

const CANCEL_REASONS = ["Customer changed their mind", "Duplicate order", "Payment failed", "Ordered by mistake"];

type Target = "pending" | "confirmed" | "shipped" | "delivered" | "cancelled";

function chooseTarget(ageDays: number): Target {
  const r = rand();
  if (ageDays < 1) return r < 0.5 ? "pending" : "confirmed";
  if (ageDays < 3) return r < 0.15 ? "confirmed" : r < 0.6 ? "shipped" : r < 0.85 ? "delivered" : "cancelled";
  return r < 0.9 ? "delivered" : "cancelled";
}

const ymd = (d: Date) => d.toISOString().slice(0, 10).replace(/-/g, "");

async function backdateAudit(filter: Record<string, unknown>, at: Date) {
  const row = await AuditLog.findOne(filter).sort({ _id: -1 }).lean();
  if (row) await AuditLog.collection.updateOne({ _id: row._id }, { $set: { createdAt: at } });
}

// Rewrites an order's timestamps (and everything that references it) to its simulated timeline
async function backdateOrder(orderId: string, times: Date[]) {
  const _id = new Types.ObjectId(orderId);
  const order = await Order.findById(_id).lean();
  const created = times[0];
  const last = times[times.length - 1];
  const orderNumber = order!.orderNumber.replace(/^ORD-\d{8}/, `ORD-${ymd(created)}`);

  const set: Record<string, unknown> = { createdAt: created, updatedAt: last, orderNumber };
  times.forEach((t, i) => {
    set[`statusHistory.${i}.at`] = t;
  });
  await Order.collection.updateOne({ _id }, { $set: set });

  const audits = await AuditLog.find({ entityType: "Order", entityId: _id }).sort({ _id: 1 }).lean();
  for (const [i, a] of audits.entries()) {
    const update: Record<string, unknown> = { createdAt: times[Math.min(i, times.length - 1)] };
    if (i === 0) update["after.orderNumber"] = orderNumber;
    await AuditLog.collection.updateOne({ _id: a._id }, { $set: update });
  }

  const movements = await StockMovement.find({ orderId: _id }).lean();
  for (const m of movements) {
    await StockMovement.collection.updateOne(
      { _id: m._id },
      { $set: { createdAt: m.type === "sale" ? created : last } }
    );
  }
}

async function main() {
  if (!process.env.MONGODB_DB_NAME?.includes("demo")) {
    throw new Error('Refusing to run: set MONGODB_DB_NAME to a name containing "demo", e.g. MONGODB_DB_NAME=inventory_demo');
  }
  await connectDB();
  if (!mongoose.connection.name.includes("demo")) {
    throw new Error(`Refusing to seed database "${mongoose.connection.name}"`);
  }

  if (await Product.estimatedDocumentCount()) {
    if (!process.argv.includes("--reset")) {
      throw new Error("The demo database already has data. Re-run with --reset to wipe and rebuild it.");
    }
    await mongoose.connection.dropDatabase();
  }
  for (const m of [User, Product, Order, StockMovement, IdempotencyKey, AuditLog, RefreshToken]) {
    await m.syncIndexes();
  }

  const now = Date.now();
  const startAt = new Date(now - (DAYS + 5) * DAY);

  // People
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const adminDoc = await User.create({ name: "Demo Admin", email: "admin@demo.dev", passwordHash, role: "admin" });
  const admin: Actor = { id: adminDoc.id, role: "admin" };
  const mgr = await registerUser(
    { name: "Demo Manager", email: "manager@demo.dev", password: DEMO_PASSWORD, role: "manager" },
    admin
  );
  const stf = await registerUser(
    { name: "Demo Staff", email: "staff@demo.dev", password: DEMO_PASSWORD, role: "staff" },
    admin
  );
  const manager: Actor = { id: mgr.id, role: "manager" };
  const staff: Actor = { id: stf.id, role: "staff" };

  // Catalogue
  const products: { id: string; sku: string }[] = [];
  for (const [sku, name, pricePaise] of CATALOG) {
    const p = await createProduct(
      { sku, name, description: "", pricePaise, initialStock: int(40, 120), reorderLevel: int(10, 25) },
      manager
    );
    products.push({ id: p.id, sku });
  }

  // Everything created so far "happened" before the simulated period
  await Promise.all([
    User.collection.updateMany({}, { $set: { createdAt: startAt, updatedAt: startAt } }),
    Product.collection.updateMany({}, { $set: { createdAt: startAt, updatedAt: startAt } }),
    StockMovement.collection.updateMany({ note: "Initial stock" }, { $set: { createdAt: startAt } }),
    AuditLog.collection.updateMany({ action: { $in: ["PRODUCT_CREATED", "USER_CREATED"] } }, { $set: { createdAt: startAt } }),
  ]);

  const archived = new Set<string>();
  const todayStart = new Date(now);
  todayStart.setUTCHours(0, 0, 0, 0);
  let orderNo = 0;
  let skipped = 0;

  const correction = async (productId: string, delta: number, note: string, at: Date) => {
    try {
      const r = await adjustStock(productId, { type: "adjustment", quantityDelta: delta, note }, manager);
      await StockMovement.collection.updateOne({ _id: new Types.ObjectId(r.movementId) }, { $set: { createdAt: at } });
      await backdateAudit({ entityType: "Product", entityId: new Types.ObjectId(productId), action: "STOCK_ADJUSTED" }, at);
    } catch (err) {
      if (!(err instanceof AppError && err.statusCode === 409)) throw err;
    }
  };

  for (let d = DAYS; d >= 0; d--) {
    const dayStart = todayStart.getTime() - d * DAY;

    // Restock products that are running low
    const levels = await Product.find({ isActive: true }).select("stock reorderLevel").lean();
    for (const p of levels) {
      if (p.stock <= p.reorderLevel && rand() < 0.7) {
        const at = new Date(dayStart + 2 * HOUR);
        const r = await adjustStock(String(p._id), { type: "restock", quantityDelta: int(40, 90), note: "Supplier delivery" }, manager);
        await StockMovement.collection.updateOne({ _id: new Types.ObjectId(r.movementId) }, { $set: { createdAt: at } });
        await backdateAudit({ entityType: "Product", entityId: p._id, action: "STOCK_ADJUSTED" }, at);
      }
    }

    // A few one-off events
    if (d === 30) await correction(products[6].id, -3, "Damaged in storage", new Date(dayStart + 5 * HOUR));
    if (d === 12) await correction(products[10].id, 5, "Stock count correction", new Date(dayStart + 5 * HOUR));
    if (d === 20) {
      const old = products[17]; // the 64 GB pen drive is discontinued
      await archiveProduct(old.id, manager);
      archived.add(old.id);
      await backdateAudit({ entityType: "Product", entityId: new Types.ObjectId(old.id), action: "PRODUCT_ARCHIVED" }, new Date(dayStart + 4 * HOUR));
    }

    // Orders for the day
    const weekend = [0, 6].includes(new Date(dayStart + 12 * HOUR).getUTCDay());
    const count = weekend ? int(0, 1) : int(1, 3);

    for (let i = 0; i < count; i++) {
      const createdAt = new Date(dayStart + (3.5 + rand() * 11) * HOUR); // business hours in IST
      if (createdAt.getTime() > now) continue;

      const available = products.filter((p) => !archived.has(p.id));
      const chosen = new Set<string>();
      const wanted = int(1, 3);
      while (chosen.size < wanted) chosen.add(pick(available).id);
      const items = [...chosen].map((productId) => ({ productId, quantity: int(1, 3) }));

      const [customerName, customerEmail] = pick(CUSTOMERS);
      const creator = pick([staff, staff, manager, admin]);
      orderNo += 1;

      let orderId: string;
      try {
        const res = await createOrder({ customerName, customerEmail, items }, `demo-${orderNo}`, creator);
        orderId = (res.body as { id: string }).id;
      } catch (err) {
        if (err instanceof AppError && err.statusCode === 409) {
          skipped += 1;
          continue;
        }
        throw err;
      }

      // Walk the order through its lifecycle as far as the simulated clock allows
      const times: Date[] = [createdAt];
      let t = createdAt.getTime();
      const step = async (to: OrderStatus, minH: number, maxH: number, actor: Actor) => {
        t += (minH + rand() * (maxH - minH)) * HOUR;
        if (t > now) return false;
        await updateOrderStatus(orderId, to, undefined, actor);
        times.push(new Date(t));
        return true;
      };

      const target = chooseTarget((now - createdAt.getTime()) / DAY);
      const worker = pick([staff, manager]);

      if (target === "cancelled") {
        if (rand() < 0.5) await step("confirmed", 1, 3, worker);
        t += (1 + rand() * 10) * HOUR;
        if (t <= now) {
          await cancelOrder(orderId, pick(CANCEL_REASONS), manager);
          times.push(new Date(t));
        }
      } else if (target !== "pending") {
        if (await step("confirmed", 1, 3, worker)) {
          if (target !== "confirmed" && (await step("shipped", 6, 24, worker))) {
            if (target === "delivered") await step("delivered", 24, 72, manager);
          }
        }
      }

      await backdateOrder(orderId, times);
      if (orderNo % 10 === 0) console.log(`  ...${orderNo} orders processed`);
    }
  }

  await IdempotencyKey.deleteMany({});

  const statuses: OrderStatus[] = ["pending", "confirmed", "shipped", "delivered", "cancelled"];
  console.log("\nDemo data ready in database:", mongoose.connection.name);
  console.log(`  users: 3, products: ${products.length}, orders: ${await Order.countDocuments()} (skipped ${skipped})`);
  for (const s of statuses) console.log(`  ${s.padEnd(10)} ${await Order.countDocuments({ status: s })}`);
  const rec = await getStockReconciliation({});
  console.log(`  stock reconciliation: ${rec.productsWithDrift} of ${rec.productsChecked} products with drift`);
  console.log("\nSign in with (password for all: " + DEMO_PASSWORD + ")");
  console.log("  admin@demo.dev, manager@demo.dev, staff@demo.dev");

  await disconnectDB();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});