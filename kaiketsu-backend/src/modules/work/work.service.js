import { badRequest, conflict, forbidden, notFound } from "../../core/errors.js";
import { withTransaction } from "../../core/transaction.js";
import audit from "../audit/audit.service.js";
import User from "../users/user.model.js";
import { Shift, Leave, Task, Holiday } from "./work.model.js";

export function manages(auth) {
  return auth.permissions["users.manage"] === "company" || auth.roles.some((r) => r.isSystem && r.key === "HR");
}
function today(auth) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: auth.company.settings.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (t) => parts.find((p) => p.type === t).value;
  return [part("year"), part("month"), part("day")].join("-");
}
const identity = (row) => ({ id: row._id, version: row.__v });
const scope = (auth, team) => (team ? {} : { owner: auth.user._id });

export async function overview(auth, { team }) {
  const manager = manages(auth);
  if (team && !manager) throw forbidden();
  const filter = scope(auth, team);
  const date = today(auth);
  const [shifts, leaves, tasks, holidays, current, upcoming] = await Promise.all([
    Shift.find(filter).sort({ start: -1 }).limit(100).lean(),
    Leave.find(filter).sort({ reserved: -1, createdAt: -1 }).limit(100).lean(),
    Task.find(filter).sort({ due: 1, createdAt: -1 }).limit(200).lean(),
    Holiday.find().sort({ date: -1 }).limit(100).lean(),
    Shift.findOne({ owner: auth.user._id, $or: [{ end: null }, { date }] })
      .sort({ end: 1 })
      .lean(),
    Holiday.findOne({ date: { $gte: date } })
      .sort({ date: 1 })
      .lean(),
  ]);
  const ids = [...shifts, ...leaves, ...tasks].map((r) => r.owner);
  const people = await User.find({ _id: { $in: ids } })
    .select("firstName lastName")
    .lean();
  const names = new Map(people.map((p) => [String(p._id), p.firstName + " " + p.lastName]));
  const owned = (r) => ({ ...identity(r), owner: r.owner, person: names.get(String(r.owner)) ?? "Archived employee" });
  const paused = (r) => Boolean(r.breaks?.length && !r.breaks.at(-1).end);
  const breakTime = (r) => (r.breaks ?? []).reduce((sum, b) => sum + ((b.end ?? Date.now()) - b.start), 0);
  const minutes = (r) => (r.end ? Math.max(0, Math.round((r.end - r.start - breakTime(r)) / 60000)) : 0);
  const attendance = shifts.map((r) => ({
    ...owned(r),
    date: r.date,
    start: r.start,
    end: r.end,
    minutes: minutes(r),
    breakMinutes: Math.round(breakTime(r) / 60000),
    paused: paused(r),
  }));
  return {
    today: date,
    timezone: auth.company.settings.timezone,
    manager,
    team,
    clock: current ? (current.end ? "Complete" : paused(current) ? "On break" : "Working") : "Ready",
    shifts: attendance,
    holidays: holidays.map((r) => ({ ...identity(r), date: r.date, name: r.name })),
    leaves: leaves.map((r) => ({
      ...owned(r),
      from: r.from,
      to: r.to,
      category: r.category,
      status: r.status,
      days: r.days.length,
    })),
    tasks: tasks.map((r) => ({
      ...owned(r),
      title: r.title,
      status: r.status,
      priority: r.priority,
      due: r.due,
      checklist: (r.checklist ?? []).map((i) => ({ id: i._id, text: i.text, done: i.done })),
    })),
    summary: {
      minutes: attendance.reduce((sum, r) => sum + r.minutes, 0),
      pending: leaves.filter((r) => r.status === "Pending").length,
      overdue: tasks.filter((r) => r.due <= date && r.status !== "Done").length,
      nextHoliday: upcoming?.name ?? null,
    },
  };
}

async function record(row, action, before = null) {
  const after = { status: row.status, date: row.date, owner: row.owner };
  await audit.record({
    action: "work." + action,
    entityType: row.constructor.modelName,
    entityId: row._id,
    before,
    after,
  });
  return identity(row);
}
async function revision(Model, id, version, filter = {}) {
  const row = await Model.findOne({ _id: id, ...filter });
  if (!row) throw notFound("Record not found");
  if (row.__v !== version) throw conflict("This record changed. Refresh and try again.", "CONCURRENT_MODIFICATION");
  return row;
}

export const clock = (auth, action) =>
  withTransaction(async () => {
    const owner = auth.user._id,
      date = today(auth);
    if (action === "in") {
      if (await Leave.exists({ owner, days: date, status: "Approved" }))
        throw conflict("You are on approved leave today.");
      if (await Shift.exists({ owner, $or: [{ end: null }, { date }] }))
        throw conflict("A shift already exists for this day or is still open.");
      const row = await Shift.create({ owner, date, start: new Date() });
      return record(row, "clocked-in");
    }
    const row = await Shift.findOne({ owner, end: null });
    if (!row) throw conflict("No open shift.");
    const last = row.breaks.at(-1);
    if (last && !last.end) {
      if (action !== "resume") throw conflict("Resume your shift first.");
      last.end = new Date();
      await row.save();
      return record(row, "resumed");
    }
    if (action === "resume") throw conflict("No active break.");
    if (action === "break") {
      row.breaks.push({ start: new Date() });
      await row.save();
      return record(row, "break-started");
    }
    row.end = new Date();
    await row.save();
    return record(row, "clocked-out");
  });

export const holiday = (auth, data, id) =>
  withTransaction(async () => {
    if (!manages(auth)) throw forbidden();
    if (!id) {
      if (await Holiday.exists({ date: data.date })) throw conflict("A holiday already exists on that date.");
      return record(await Holiday.create(data), "holiday-added");
    }
    const row = await revision(Holiday, id, data.version);
    const result = await Holiday.deleteOne({ _id: id, __v: data.version });
    if (!result.deletedCount) throw conflict("Holiday already removed.");
    return record(row, "holiday-removed");
  });

export const requestLeave = (auth, data) =>
  withTransaction(async () => {
    const { from, to } = data;
    if (from < today(auth) || to < from || Date.parse(to) - Date.parse(from) > 89 * 86400000)
      throw badRequest("Choose up to 90 calendar days starting today or later.");
    const holidays = new Set((await Holiday.find({ date: { $gte: from, $lte: to } }).lean()).map((r) => r.date));
    const days = [];
    for (let ms = Date.parse(from); ms <= Date.parse(to); ms += 86400000) {
      const d = new Date(ms),
        iso = d.toISOString().slice(0, 10);
      if (auth.company.settings.workingDays.includes(d.getUTCDay()) && !holidays.has(iso)) days.push(iso);
    }
    if (!days.length) throw badRequest("No scheduled workdays in that period.");
    const owner = auth.user._id;
    if (await Leave.exists({ owner, reserved: true, days: { $in: days } }))
      throw conflict("Those dates overlap another request.");
    if (await Shift.exists({ owner, date: { $in: days } })) throw conflict("Attendance exists for this period.");
    const row = await Leave.create({ ...data, owner, days });
    return record(row, "leave-requested");
  });
export const decideLeave = (auth, id, { version, status }) =>
  withTransaction(async () => {
    const cancel = status === "Cancelled";
    if (!cancel && !manages(auth)) throw forbidden();
    const row = await revision(Leave, id, version, cancel ? { owner: auth.user._id } : {});
    if (!cancel && row.owner.equals(auth.user._id)) throw forbidden("Ask another reviewer to decide your request.");
    if (row.status !== "Pending") throw conflict("Only pending requests can change.");
    if (status === "Approved" && (await Shift.exists({ owner: row.owner, date: { $in: row.days } })))
      throw conflict("Attendance already recorded.");
    row.status = status;
    row.reserved = status === "Approved";
    row.reviewer = auth.user._id;
    await row.save();
    return record(row, "leave-decided", { status: "Pending" });
  });

export const createTask = (auth, data) =>
  withTransaction(async () => {
    const owner = data.owner ?? auth.user.id;
    if (owner !== auth.user.id && !manages(auth)) throw forbidden();
    if (!(await User.exists({ _id: owner, status: "Active" }))) throw badRequest("Select an active employee.");
    const checklist = data.checklist.map((text) => ({ text }));
    return record(await Task.create({ ...data, checklist, owner, creator: auth.user._id }), "task-created");
  });
export const changeTask = (auth, id, { version, status, item, done }) =>
  withTransaction(async () => {
    const row = await revision(Task, id, version, scope(auth, manages(auth)));
    const before = { status: row.status };
    if (item) {
      const entry = row.checklist.id(item);
      if (!entry) throw notFound("Checklist item not found.");
      if (row.status === "Done") throw conflict("Reopen this task before editing its checklist.");
      entry.done = done;
      await row.save();
      return record(row, "checklist-updated", before);
    }
    if (status === "Done" && row.checklist.some((entry) => !entry.done))
      throw conflict("Complete all checklist items first.");
    if (status === row.status) throw conflict("Task already has that status.");
    row.status = status;
    await row.save();
    return record(row, "task-updated", before);
  });
