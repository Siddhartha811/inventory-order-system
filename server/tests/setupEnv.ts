import { randomUUID } from "crypto";

const base = process.env.TEST_MONGO_URI;
if (!base) throw new Error("TEST_MONGO_URI is missing: Jest global setup did not run");

// Every test file gets its own database, so files can run in parallel
const url = new URL(base);
url.pathname = `/test_${randomUUID().replace(/-/g, "").slice(0, 12)}`;

process.env.NODE_ENV = "test";
process.env.MONGODB_URI = url.toString();
process.env.JWT_ACCESS_SECRET = "test-secret-test-secret-test-secret-123456";

process.env.LOGIN_IP_FAILURE_LIMIT = "1000";
process.env.LOGIN_ACCOUNT_FAILURE_LIMIT = "1000";
process.env.PASSWORD_FAILURE_LIMIT = "1000";
process.env.API_RATE_LIMIT = "100000";