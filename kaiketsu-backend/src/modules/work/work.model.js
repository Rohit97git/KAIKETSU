import mongoose from "mongoose";
import tenantPlugin from "../../core/plugins/tenant.plugin.js";
const person = { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true };
const day = { type: String, required: true };
function model(name, fields, indexes) {
  const schema = new mongoose.Schema(fields, { timestamps: true, optimisticConcurrency: true });
  schema.plugin(tenantPlugin);
  for (const [keys, options] of indexes) schema.index({ company: 1, ...keys }, options);
  return mongoose.model(name, schema);
}
export const Shift = model(
  "WorkShift",
  {
    owner: person,
    date: day,
    start: { type: Date, required: true },
    end: { type: Date, default: null },
    breaks: [{ start: Date, end: Date }],
  },
  [
    [{ owner: 1, date: 1 }, { unique: true }],
    [{ owner: 1 }, { unique: true, partialFilterExpression: { end: null } }],
  ],
);
export const Holiday = model("WorkHoliday", { name: { type: String, required: true }, date: day }, [
  [{ date: 1 }, { unique: true }],
]);
export const Leave = model(
  "WorkLeave",
  {
    owner: person,
    from: day,
    to: day,
    days: [String],
    category: { type: String, enum: ["Annual", "Sick", "Personal"] },
    status: { type: String, enum: ["Pending", "Approved", "Rejected", "Cancelled"], default: "Pending" },
    reserved: { type: Boolean, default: true },
    reviewer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  [
    [
      { owner: 1, days: 1 },
      { unique: true, partialFilterExpression: { reserved: true } },
    ],
    [{ status: 1, from: 1 }, {}],
  ],
);
export const Task = model(
  "WorkTask",
  {
    owner: person,
    creator: person,
    title: { type: String, required: true },
    checklist: [{ text: { type: String, required: true }, done: { type: Boolean, default: false } }],
    due: day,
    priority: { type: String, enum: ["Low", "Normal", "High"] },
    status: { type: String, enum: ["To do", "In progress", "Done"], default: "To do" },
  },
  [[{ owner: 1, status: 1, due: 1 }, {}]],
);
