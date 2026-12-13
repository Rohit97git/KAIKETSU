import mongoose from "mongoose";
import tenantPlugin from "../../core/plugins/tenant.plugin.js";

const auditLogSchema = new mongoose.Schema(
  {
    action: { type: String, required: true, index: true }, // e.g. "user.status.changed"
    entityType: { type: String, required: true },          // e.g. "User"
    entityId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    before: { type: mongoose.Schema.Types.Mixed, default: null },
    after: { type: mongoose.Schema.Types.Mixed, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: null },
    requestId: { type: String },
    ip: { type: String },
    userAgent: { type: String },
  },
  { timestamps: { createdAt: true, updatedAt: false }, minimize: false },
);

auditLogSchema.plugin(tenantPlugin);
auditLogSchema.index({ company: 1, createdAt: -1 });
auditLogSchema.index({ company: 1, entityType: 1, entityId: 1, createdAt: -1 });

// Append-only: an audit trail that can be edited is not an audit trail.
const rejectChange = () => {
  throw new Error("Audit log entries are append-only");
};
auditLogSchema.pre(
  ["updateOne", "updateMany", "findOneAndUpdate", "replaceOne", "findOneAndReplace", "deleteOne", "deleteMany", "findOneAndDelete"],
  rejectChange,
);
auditLogSchema.pre("save", function onlyInsert() {
  if (!this.isNew) rejectChange();
});

const AuditLog = mongoose.model("AuditLog", auditLogSchema);
export default AuditLog;
