import mongoose from "mongoose";
import { getTenantId } from "../context.js";
import { AppError, ErrorCodes } from "../errors.js";

// Pass to .setOptions() for the few queries that legitimately run before the
// tenant is known (login, token refresh, loading the user in the auth middleware).
export const UNSCOPED = Object.freeze({ skipTenant: true });

const QUERY_OPERATIONS = [
  "countDocuments",
  "deleteMany",
  "deleteOne",
  "distinct",
  "find",
  "findOne",
  "findOneAndDelete",
  "findOneAndReplace",
  "findOneAndUpdate",
  "replaceOne",
  "updateMany",
  "updateOne",
];

const missingTenant = (modelName) =>
  new AppError(
    500,
    ErrorCodes.TENANT_CONTEXT_MISSING,
    `Refusing to query ${modelName} without a company context`,
  );

const toObjectId = (id) => (id instanceof mongoose.Types.ObjectId ? id : new mongoose.Types.ObjectId(String(id)));

// Organization-level data isolation, enforced in one place.
//
// Every query on a model using this plugin is automatically restricted to the
// company of the current request. A query with no company context throws
// instead of silently returning every company's data (fail closed).
export default function tenantPlugin(schema) {
  if (!schema.path("company")) {
    schema.add({
      company: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Company",
        required: true,
        index: true,
        immutable: true,
      },
    });
  }

  schema.pre(QUERY_OPERATIONS, function scopeQueryToTenant() {
    if (this.getOptions().skipTenant) return;

    const tenantId = getTenantId();
    if (!tenantId) throw missingTenant(this.model.modelName);

    // Overwrites any `company` the caller supplied, so it can never be widened.
    this.where({ company: toObjectId(tenantId) });
  });

  schema.pre("aggregate", function scopeAggregateToTenant() {
    if (this.options?.skipTenant) return;

    const tenantId = getTenantId();
    if (!tenantId) throw missingTenant(this._model?.modelName ?? "aggregate");

    this.pipeline().unshift({ $match: { company: toObjectId(tenantId) } });
  });

  function stampTenant() {
    if (this.$locals.skipTenant) return;

    const tenantId = getTenantId();
    if (!tenantId) throw missingTenant(this.constructor.modelName);

    if (!this.company) {
      this.company = toObjectId(tenantId);
    } else if (String(this.company) !== String(tenantId)) {
      throw new AppError(403, ErrorCodes.FORBIDDEN, "Cannot write a record that belongs to another company");
    }
  }
  // Validation runs before pre("save"), so stamp in pre("validate") to satisfy
  // `required`; check again on save in case validation was skipped.
  schema.pre("validate", stampTenant);
  schema.pre("save", stampTenant);

  // insertMany bypasses save hooks: block it so nothing slips past the stamp above.
  schema.pre("insertMany", function blockInsertMany() {
    throw new Error(`insertMany is disabled on tenant model ${this.modelName}: use create()`);
  });
}
