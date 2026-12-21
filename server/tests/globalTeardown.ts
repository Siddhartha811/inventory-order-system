import type { MongoMemoryReplSet } from "mongodb-memory-server";

export default async function globalTeardown() {
  await (globalThis as { __REPLSET__?: MongoMemoryReplSet }).__REPLSET__?.stop();
}