import { MongoMemoryReplSet } from "mongodb-memory-server";

// One in-memory replica set for the whole run (a replica set, so transactions
// are exercised for real). Each test file gets its own database on it.
let replSet;

export async function setup({ provide }) {
  replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
    instanceOpts: [{ launchTimeout: 60_000 }],
  });
  provide("mongoUri", replSet.getUri());
}

export async function teardown() {
  await replSet?.stop();
}
