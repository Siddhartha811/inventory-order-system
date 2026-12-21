import { MongoMemoryReplSet } from "mongodb-memory-server";

export default async function globalSetup() {
  const replSet = await MongoMemoryReplSet.create({
    binary: { version: "7.0.14" },
    replSet: { count: 1 },
  });
  process.env.TEST_MONGO_URI = replSet.getUri();
  (globalThis as { __REPLSET__?: MongoMemoryReplSet }).__REPLSET__ = replSet;
}