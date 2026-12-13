import mongoose from "mongoose";

const READ_OPERATIONS = [
  "countDocuments",
  "distinct",
  "find",
  "findOne",
  "findOneAndUpdate",
  "updateMany",
  "updateOne",
];

// Important business records are archived, never hard-deleted, because history
// (payroll, approvals, audit) keeps referencing them.
//
// Archived records are hidden from queries unless the query opts in with
// .setOptions({ withDeleted: true }).
export default function softDeletePlugin(schema) {
  schema.add({
    deletedAt: { type: Date, default: null, index: true },
    deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  });

  schema.pre(READ_OPERATIONS, function hideDeleted() {
    if (this.getOptions().withDeleted) return;
    if (this.getFilter().deletedAt !== undefined) return;
    this.where({ deletedAt: null });
  });

  schema.pre("aggregate", function hideDeletedInAggregate() {
    if (this.options?.withDeleted) return;
    this.pipeline().unshift({ $match: { deletedAt: null } });
  });

  schema.methods.softDelete = function softDelete(actorId) {
    this.deletedAt = new Date();
    this.deletedBy = actorId ?? null;
    return this.save();
  };
}
