import mongoose from "mongoose";
import tenantPlugin from "../../core/plugins/tenant.plugin.js";

const person = { type: mongoose.Schema.Types.ObjectId, ref: "User" };
const schema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    active: { type: Boolean, default: true },
    lead: { ...person, default: null },
    members: [person],
  },
  { timestamps: true, optimisticConcurrency: true },
);
schema.plugin(tenantPlugin);
schema.index({ company: 1, name: 1 }, { unique: true, collation: { locale: "en", strength: 2 } });
// Empty departments have no membership to reserve.
schema.index({ company: 1, members: 1 }, { unique: true, partialFilterExpression: { "members.0": { $exists: true } } });
export default mongoose.model("Department", schema);
