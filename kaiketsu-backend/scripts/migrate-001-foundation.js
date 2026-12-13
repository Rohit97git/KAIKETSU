// Migration 001: move pre-foundation data to the new structure.
//
//   node scripts/migrate-001-foundation.js --dry-run   # show what would change
//   node scripts/migrate-001-foundation.js             # apply (backs up first)
//
// What it does (safe to run more than once):
//   1. Backs up the old collections to ../backups/<timestamp>/*.json
//   2. Renames collections: companymodels -> companies, usermodels -> users
//   3. Seeds the 5 system roles for every company that lacks them
//   4. Converts each user's old `role` string into `roles: [roleId]`
//   5. Gives users without one an employee code (EMP-0001...) in join order
//   6. Syncs indexes (drops the old global employeeCode index)

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import env from "../src/config/env.js";
import { runAsTenant } from "../src/core/context.js";
import Company from "../src/modules/companies/company.model.js";
import counterService from "../src/modules/counters/counter.service.js";
import { SYSTEM_ROLES } from "../src/modules/rbac/permissions.js";
import Role from "../src/modules/rbac/role.model.js";
import "../src/modules/users/user.model.js";
import "../src/modules/audit/auditLog.model.js";
import "../src/modules/auth/auth.models.js";
import "../src/modules/counters/counter.model.js";

const DRY_RUN = process.argv.includes("--dry-run");
const LEGACY_ROLE_TO_KEY = { Admin: "ADMIN", ADMIN: "ADMIN", HR: "HR", FINANCE: "FINANCE", MANAGER: "MANAGER", EMPLOYEE: "EMPLOYEE" };
const RENAMES = [
  ["companymodels", "companies"],
  ["usermodels", "users"],
];

const log = (...args) => console.log(DRY_RUN ? "[dry-run]" : "[migrate]", ...args);

const collectionNames = async (db) => new Set((await db.listCollections().toArray()).map((c) => c.name));

const backup = async (db, names) => {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const dir = path.resolve(scriptDir, "../../backups", new Date().toISOString().replace(/[:.]/g, "-"));
  await fs.mkdir(dir, { recursive: true });
  for (const name of names) {
    const docs = await db.collection(name).find().toArray();
    await fs.writeFile(path.join(dir, `${name}.json`), JSON.stringify(docs, null, 2));
    log(`backed up ${docs.length} document(s) from ${name}`);
  }
  log(`backup folder: ${dir}`);
};

const main = async () => {
  // No auto-creation: otherwise Mongoose creates empty "companies"/"users" collections
  // on connect, which would block the renames below.
  await mongoose.connect(env.mongoUri, { autoCreate: false, autoIndex: false });
  const db = mongoose.connection.db;
  log(`database: ${db.databaseName}`);

  let existing = await collectionNames(db);
  const toBackUp = [...existing].filter((name) => ["companymodels", "usermodels", "companies", "users"].includes(name));
  if (!DRY_RUN && toBackUp.length) await backup(db, toBackUp);

  // 1. Collection renames
  for (const [from, to] of RENAMES) {
    if (!existing.has(from)) continue;
    if (existing.has(to)) {
      if ((await db.collection(to).countDocuments()) > 0) {
        throw new Error(`Both ${from} and ${to} contain data. Merge them by hand before running this migration.`);
      }
      log(`drop empty collection ${to}`);
      if (!DRY_RUN) await db.collection(to).drop();
      existing.delete(to);
    }
    log(`rename collection ${from} -> ${to}`);
    if (!DRY_RUN) await db.collection(from).rename(to);
  }
  existing = await collectionNames(db);
  const companiesName = existing.has("companymodels") ? "companymodels" : "companies";
  const usersName = existing.has("usermodels") ? "usermodels" : "users";
  const usersCollection = db.collection(usersName);

  // 2-4. Per company
  const companies = await db.collection(companiesName).find().toArray();
  for (const company of companies) {
    await runAsTenant(company._id, async () => {
      log(`company ${company.companyCode} (${company._id})`);

      const roleIds = {};
      for (const definition of SYSTEM_ROLES) {
        let role = DRY_RUN ? null : await Role.findOne({ key: definition.key });
        if (!role) {
          log(`  seed role ${definition.key}`);
          if (!DRY_RUN) role = await Role.create({ ...definition, isSystem: true });
        }
        roleIds[definition.key] = role?._id;
      }

      const users = await usersCollection.find({ company: company._id }).sort({ createdAt: 1, _id: 1 }).toArray();
      for (const user of users) {
        const set = {};
        const unset = {};

        if (!Array.isArray(user.roles) || user.roles.length === 0) {
          const key = LEGACY_ROLE_TO_KEY[user.role] ?? "EMPLOYEE";
          set.roles = [roleIds[key]];
          log(`  ${user.email}: role "${user.role ?? "(none)"}" -> ${key}`);
        }
        if (user.role !== undefined) unset.role = "";
        if (!user.employeeCode) {
          set.employeeCode = DRY_RUN ? "EMP-????" : await counterService.nextCode("employee");
          log(`  ${user.email}: employee code ${set.employeeCode}`);
        }
        if (user.tokenVersion === undefined) set.tokenVersion = 0;
        if (user.deletedAt === undefined) set.deletedAt = null;
        if (user.manager === undefined) set.manager = null;

        const update = {};
        if (Object.keys(set).length) update.$set = set;
        if (Object.keys(unset).length) update.$unset = unset;
        if (Object.keys(update).length && !DRY_RUN) {
          await usersCollection.updateOne({ _id: user._id }, update);
        }
      }

      if (company.settings === undefined) {
        log("  add default company settings");
        if (!DRY_RUN) await Company.updateOne({ _id: company._id }, { $set: { settings: new Company().settings.toObject() } });
      }
    });
  }

  // 5. Indexes: create the new ones, drop ones no longer in the schemas.
  if (DRY_RUN) {
    log("would sync indexes for:", Object.keys(mongoose.models).join(", "));
  } else {
    for (const model of Object.values(mongoose.models)) {
      const dropped = await model.syncIndexes();
      if (dropped.length) log(`  ${model.modelName}: dropped stale index(es) ${dropped.join(", ")}`);
    }
  }

  log("done");
};

main()
  .catch((error) => {
    console.error("[migrate] FAILED:", error);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
