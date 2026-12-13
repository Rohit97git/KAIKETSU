import mongoose from "mongoose";
import tenantPlugin from "../../core/plugins/tenant.plugin.js";
import { isValidGrant } from "./permissions.js";

const roleSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      match: [/^[A-Z][A-Z0-9_]{1,39}$/, "Role key must be 2-40 characters: letters, digits, underscore"],
    },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    description: { type: String, trim: true, maxlength: 250, default: "" },
    permissions: {
      type: [String],
      default: [],
      validate: {
        validator: (grants) => grants.every(isValidGrant),
        message: "Role contains an unknown permission or scope",
      },
    },
    isSystem: { type: Boolean, default: false, immutable: true },
  },
  { timestamps: true, optimisticConcurrency: true },
);

roleSchema.plugin(tenantPlugin);
roleSchema.index({ company: 1, key: 1 }, { unique: true });

const Role = mongoose.model("Role", roleSchema);
export default Role;
