import mongoose from "mongoose";
import { env } from "./env";

export async function connectDB(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });

  const db = mongoose.connection.db;
  if (!db) throw new Error("Database handle unavailable");

  const hello = await db.admin().command({ hello: 1 });
  if (!hello.setName) {
    throw new Error("MongoDB is not a replica set; transactions are unavailable");
  }

  console.log(`MongoDB connected: ${mongoose.connection.name} (replica set: ${hello.setName})`);
}

export async function disconnectDB(): Promise<void> {
  await mongoose.disconnect();
}