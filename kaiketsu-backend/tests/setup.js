import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, inject } from "vitest";

// Must be set before anything imports src/config/env.js.
Object.assign(process.env, {
  NODE_ENV: "test",
  MONGO_URI: inject("mongoUri"),
  JWT_SECRET: "test-secret-that-is-definitely-longer-than-32-chars",
  BCRYPT_ROUNDS: "4",
  RATE_LIMIT_MAX: "100000",
  AUTH_RATE_LIMIT_MAX: "100000",
  LOGIN_MAX_ATTEMPTS: "5",
});

const { default: mongoose } = await import("mongoose");
const { default: connectDatabase } = await import("../src/config/database.js");

beforeAll(async () => {
  await connectDatabase({ dbName: `kaiketsu_test_${randomUUID().slice(0, 8)}` });
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
