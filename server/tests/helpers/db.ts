import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../../src/config/db";
import { User } from "../../src/models/User";
import { Product } from "../../src/models/Product";
import { Order } from "../../src/models/Order";
import { StockMovement } from "../../src/models/StockMovement";
import { IdempotencyKey } from "../../src/models/IdempotencyKey";
import { AuditLog } from "../../src/models/AuditLog";
import { RefreshToken } from "../../src/models/RefreshToken";

// Safety net: never let a test wipe a real database
function assertTestDb() {
  const name = mongoose.connection.name ?? "";
  if (!name.startsWith("test_")) {
    throw new Error(`Refusing to run against database "${name}"`);
  }
}

export async function setupDb() {
  await connectDB();
  assertTestDb();
  // Creates collections and indexes (transactions need the collections to exist)
  for (const m of [User, Product, Order, StockMovement, IdempotencyKey, AuditLog, RefreshToken]) {
    await m.syncIndexes();
  }
}

export async function clearDb() {
  assertTestDb();
  for (const c of Object.values(mongoose.connection.collections)) {
    await c.deleteMany({});
  }
}

export async function teardownDb() {
  if (mongoose.connection.readyState === 0) return; // never connected, nothing to clean
  assertTestDb();
  await mongoose.connection.dropDatabase();
  await disconnectDB();
}