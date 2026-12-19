import { connectDB, disconnectDB } from "../config/db";
import { User } from "../models/User";
import { Product } from "../models/Product";
import { Order } from "../models/Order";
import { StockMovement } from "../models/StockMovement";
import { IdempotencyKey } from "../models/IdempotencyKey";
import { AuditLog } from "../models/AuditLog";

async function main() {
  await connectDB();
  for (const m of [User, Product, Order, StockMovement, IdempotencyKey, AuditLog]) {
    await m.syncIndexes();
    console.log(`Indexes synced: ${m.collection.name}`);
  }
  await disconnectDB();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});