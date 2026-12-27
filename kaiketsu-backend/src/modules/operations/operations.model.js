import mongoose from "mongoose";
import tenant from "../../core/plugins/tenant.plugin.js";
const oid = mongoose.Schema.Types.ObjectId;
const mixed = mongoose.Schema.Types.Mixed;
function model(name, fields, indexes) {
  const s = new mongoose.Schema(fields, { timestamps: true, optimisticConcurrency: true });
  s.plugin(tenant);
  for (const [spec, options] of indexes) s.index({ company: 1, ...spec }, options);
  return mongoose.model(name, s);
}
export const Entry = model(
  "BusinessEntry",
  {
    kind: { type: String, immutable: true, required: true },
    code: { type: String, required: true, immutable: true },
    title: { type: String, required: true },
    description: String,
    state: String,
    values: mixed,
    currency: String,
    totalMinor: Number,
    owner: { type: oid, required: true, immutable: true },
    assignee: oid,
    parent: oid,
    reviewers: [String],
    stage: { type: Number, default: 0 },
    decisions: [oid],
    archived: { type: Boolean, default: false },
    activity: [{ actor: oid, by: String, event: String, note: String, at: { type: Date, default: Date.now } }],
    attachment: { name: String, size: Number, content: { type: Buffer, select: false } },
  },
  [
    [{ code: 1 }, { unique: true }],
    [{ kind: 1, archived: 1, updatedAt: -1 }, {}],
    [{ owner: 1, state: 1 }, {}],
    [{ parent: 1 }, {}],
  ],
);
export const Preferences = model(
  "OperationsPreferences",
  {
    name: String,
    color: String,
    revision: Number,
    disabled: [String],
    rules: [{ kind: String, roles: [String], threshold: Number, extra: String }],
    fields: [{ kind: String, key: String, label: String, required: Boolean }],
  },
  [],
);
export const Notice = model(
  "InboxNotice",
  {
    recipient: { type: oid, required: true },
    record: oid,
    kind: String,
    message: String,
    readAt: { type: Date, default: null },
  },
  [[{ recipient: 1, createdAt: -1 }, {}]],
);
