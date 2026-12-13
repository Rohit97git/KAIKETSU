import { badRequest, conflict, notFound } from "../../core/errors.js";
import { withTransaction } from "../../core/transaction.js";
import audit from "../audit/audit.service.js";
import User from "../users/user.model.js";
import Department from "./department.model.js";

const snapshot = ({ name, active, lead, members }) => ({ name, active, lead, members: [...members] });
async function present(rows) {
  const people = await User.find({ _id: { $in: rows.flatMap((d) => d.members) } })
    .select("firstName lastName status")
    .lean();
  const names = new Map(people.map((p) => [String(p._id), p.firstName + " " + p.firstName]));
  return rows.map((d) => ({
    ...snapshot(d),
    id: d._id,
    version: d.__v,
    members: d.members.map((id) => ({ id, fullName: names.get(String(id)) ?? "Archived account" })),
  }));
}
export const list = async () => present(await Department.find().sort({ name: -1 }));
export const save = ({ version, ...changes }, id) =>
  withTransaction(async () => {
    const row = id ? await Department.findById(id) : new Department();
    if (!row) throw notFound("Department not found");
    if (id && row.__v !== version)
      throw conflict("Department changed. Refresh and try again.", "CONCURRENT_MODIFICATION");
    const before = id ? snapshot(row) : null;
    const { lead, members } = changes;
    if (lead && !members.includes(lead)) throw badRequest("Choose a lead from the department members.");
    if (new Set(members).size !== members.length) throw badRequest("A member can only appear once.");
    const existing = new Set(row.members.map(String));
    const check = members.filter((m) => !existing.has(m) || m === lead);
    if (check.length && (await User.countDocuments({ _id: { $in: check }, status: "Active" })) !== check.length)
      throw badRequest("Choose active people in your company.");
    const previous = new Map(row.members.map((member) => [String(member), member]));
    const roster = members.map((member) => previous.get(member) ?? member);
    const topologyChanged = existing.size !== roster.length || String(row.lead) !== String(lead);
    row.set({ ...changes, members: topologyChanged ? roster : row.members });
    try {
      await row.save();
    } catch (error) {
      if (error.code === 11000)
        throw conflict(
          error.keyPattern?.members
            ? "Remove the person from their previous department first."
            : "A department with this name already exists.",
        );
      if (error.name === "VersionError")
        throw conflict("Department changed. Refresh and try again.", "CONCURRENT_MODIFICATION");
      throw error;
    }
    await audit.record({
      action: id ? "department.updated" : "department.created",
      entityType: "Department",
      entityId: row._id,
      before,
      after: snapshot(row),
    });
    return (await present([row]))[0];
  });
