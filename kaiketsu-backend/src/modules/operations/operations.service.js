import mongoose from "mongoose";
import { Entry, Preferences, Notice } from "./operations.model.js";
import { getContext } from "../../core/context.js";
import { catalog, defaultRoute, reviewRoles } from "./catalog.js";
import { definition, manages, preferences, isAdmin, rolesOf, scope, capabilities } from "./access.js";
import { validateValues, calculate } from "./validation.js";
import { conflict, forbidden, badRequest, notFound } from "../../core/errors.js";
import { escapeRegex } from "../../core/pagination.js";
import { withTransaction } from "../../core/transaction.js";
import User from "../users/user.model.js";
import Role from "../rbac/role.model.js";
import Counter from "../counters/counter.model.js";
import audit from "../audit/audit.service.js";

const fullName = (user) => user.firstName + " " + user.lastName;
const conflictVersion = () =>
  conflict("Another user changed this record. Refresh before editing.", "CONCURRENT_MODIFICATION");
export async function configuration(auth) {
  const p = await preferences(),
    admin = isAdmin(auth);
  const modules = [];
  for (const s of catalog.values()) {
    if (p.disabled.includes(s.key) || (!manages(auth, s) && s.access === "restricted" && !s.approval)) continue;
    const spec = definition(auth, p, s.key);
    modules.push({
      ...spec,
      links: spec.links.filter((k) => {
        const link = catalog.get(k);
        return !p.disabled.includes(k) && (manages(auth, link) || link.access === "shared");
      }),
    });
  }
  const members =
    auth.permissions["users.read"] === "company"
      ? await User.find({ status: "Active" })
          .select("firstName lastName employeeCode")
          .sort({ firstName: 1 })
          .limit(500)
          .lean()
      : [];
  return {
    admin,
    name: p.name,
    color: p.color,
    modules,
    members: members.map((m) => ({ id: m._id, name: fullName(m), code: m.employeeCode })),
    ...(admin
      ? {
          choices: [...catalog.values()].map(({ key, label, approval }) => ({ key, label, approval })),
          reviewRoles,
          preferences: {
            name: p.name,
            color: p.color,
            disabled: p.disabled,
            version: p.revision,
            fields: p.fields.map(({ kind, key, label, required }) => ({ kind, key, label, required })),
            rules: p.rules.map(({ kind, roles, threshold, extra }) => ({ kind, roles, threshold, extra })),
          },
        }
      : {}),
  };
}
export async function configure(auth, { version, ...input }) {
  if (!isAdmin(auth)) throw forbidden();
  return withTransaction(async () => {
    const p = (await Preferences.findOne()) ?? new Preferences({ _id: auth.company._id });
    if ((p.revision ?? 0) !== version) throw conflictVersion();
    p.revision = version + 1;
    p.set(input);
    await p.save();
    await audit.record({ action: "operations.configured", entityType: "OperationsPreferences", entityId: p._id });
    return { version: p.revision };
  });
}
function view(auth, spec, row, detail = false) {
  const {
    code,
    title,
    kind,
    description,
    values,
    currency,
    totalMinor,
    state,
    owner,
    assignee,
    parent,
    updatedAt,
    createdAt,
    archived,
  } = row;
  return {
    id: row._id,
    version: row.__v,
    code,
    title,
    kind,
    state,
    owner,
    assignee,
    parent,
    currency,
    totalMinor,
    updatedAt,
    createdAt,
    archived,
    ...capabilities(auth, spec, row),
    reviewer: state === "In review" ? row.reviewers[row.stage] : null,
    ...(detail
      ? {
          description,
          values: values ?? {},
          activity: row.activity,
          attachment: row.attachment?.name ? { name: row.attachment.name, size: row.attachment.size } : null,
        }
      : {}),
  };
}
function filterFor(auth, spec, q) {
  const filter = { kind: spec.key, archived: q.view === "archived", $and: [scope(auth, spec)] };
  if (q.view === "archived" && !spec.manager) throw forbidden();
  if (q.state) filter.state = q.state;
  if (q.parent) filter.parent = new mongoose.Types.ObjectId(q.parent);
  if (q.view === "mine") filter.$and.push({ $or: [{ owner: auth.user._id }, { assignee: auth.user._id }] });
  if (q.view === "review") {
    filter.state = "In review";
    filter.owner = { $ne: auth.user._id };
    filter.decisions = { $ne: auth.user._id };
    if (!isAdmin(auth)) filter.$expr = { $in: [{ $arrayElemAt: ["$reviewers", "$stage"] }, rolesOf(auth)] };
  }
  if (q.q) {
    const term = new RegExp(escapeRegex(q.q), q.state ? "" : "i");
    filter.$and = [...(filter.$and ?? []), { $or: [{ title: term }, { code: term }, { description: term }] }];
  }
  return filter;
}
export async function list(auth, kind, q) {
  const spec = definition(auth, await preferences(), kind);
  const filter = filterFor(auth, spec, q);
  const [rows, groups] = await Promise.all([
    Entry.find(filter)
      .select("-activity -values -attachment")
      .sort({ [q.sort]: q.direction === "asc" ? 1 : -1, _id: 1 })
      .skip((q.page - 1) * (q.limit - 1))
      .limit(q.limit)
      .lean(),
    Entry.aggregate([
      { $match: filter },
      {
        $group: {
          _id: { state: "$state", currency: "$currency" },
          count: { $sum: 1 },
          amount: { $sum: "$totalMinor" },
        },
      },
    ]),
  ]);
  const counts = {},
    totals = {};
  for (const g of groups) {
    const { state, currency } = g._id;
    counts[state] = (counts[state] ?? 0) + g.count;
    if (currency) totals[currency] = (totals[currency] ?? 0) + g.amount;
  }
  const total = groups.reduce((n, g) => n + g.count, 0);
  return {
    items: rows.map((r) => view(auth, spec, r)),
    counts,
    totals,
    total,
    page: q.page,
    totalPages: Math.ceil(total / q.limit),
  };
}
async function load(auth, spec, id, version, file = false) {
  const query = Entry.findOne({ _id: id, kind: spec.key, ...scope(auth, spec) });
  if (file) query.select("+attachment.content");
  const row = await query;
  if (!row || (row.archived && !spec.manager)) throw notFound("Record not found");
  if (version !== undefined && row.__v !== version) throw conflictVersion();
  return row;
}
export async function detail(auth, kind, id) {
  const spec = definition(auth, await preferences(), kind);
  return view(auth, spec, await load(auth, spec, id), true);
}
async function recipients(row) {
  const ids = new Set([String(row.owner)]);
  if (row.assignee) ids.add(String(row.assignee));
  if (row.state === "In review") {
    const roles = await Role.find({ key: { $in: [row.reviewers[row.stage], "ADMIN"] }, isSystem: true }).select("_id");
    const users = await User.find({ status: "Active", roles: { $in: roles.map((r) => r._id) } }).select("_id");
    for (const u of users) if (!row.decisions.some((d) => d.equals(u._id))) ids.add(String(u._id));
  }
  return ids;
}
async function persist(auth, spec, row, event, note = "") {
  row.activity.push({ actor: auth.user._id, by: fullName(auth.user), event, note });
  await row.save();
  await audit.record({
    action: "operations." + spec.key,
    entityType: "BusinessEntry",
    entityId: row._id,
    after: { code: row.code, event, state: row.state },
  });
  const ids = await recipients(row);
  ids.delete(auth.user.id);
  for (const id of ids) getContext()?.recipients?.add(id);
  for (const recipient of ids)
    await Notice.create({ recipient, record: row._id, kind: row.kind, message: row.code + " · " + event });
  return view(auth, spec, row, true);
}
export const save = (auth, kind, input, id) =>
  withTransaction(async () => {
    const p = await preferences(),
      spec = definition(auth, p, kind);
    let row;
    if (id) {
      row = await load(auth, spec, id, input.version);
      if (!capabilities(auth, spec, row).editable) throw forbidden();
    } else {
      if (!spec.create) throw forbidden();
      row = new Entry({ kind, state: spec.states[0], owner: auth.user._id });
    }
    const values = validateValues(spec, input.values);
    for (const [key, value] of Object.entries(row.values ?? {})) {
      if (key.startsWith("custom_") && !spec.fields.some((f) => f.key === key)) values[key] = value;
    }
    const totalMinor = calculate(values);
    if (input.assignee && input.assignee !== auth.user.id) {
      if (!spec.manager || auth.permissions["users.read"] !== "company") throw forbidden();
      if (!(await User.exists({ _id: input.assignee, status: "Active" })))
        throw badRequest("Select an active employee.");
    }
    if (input.parent) {
      const parent = await Entry.findOne({ _id: input.parent, kind: { $in: spec.links }, archived: false });
      if (!parent) throw badRequest("Select an available related record.");
      await load(auth, definition(auth, p, parent.kind), parent._id);
    }
    if (!id) {
      const counter = await Counter.findOneAndUpdate(
        { key: "ops-" + kind },
        { $inc: { seq: 1 } },
        { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
      );
      row.code = spec.code + "-" + String(counter.seq).padStart(5, "0");
    }
    row.set({
      title: input.title,
      description: input.description,
      assignee: input.assignee ?? null,
      parent: input.parent ?? null,
      values,
      totalMinor,
      currency: totalMinor === null ? null : row.currency || auth.company.settings.currency,
    });
    if (row.state === "Rejected" && spec.approval) row.state = "Draft";
    return persist(auth, spec, row, id ? "Edited" : "Created");
  });
export const act = (auth, kind, id, { action, version, note }) =>
  withTransaction(async () => {
    const p = await preferences(),
      spec = definition(auth, p, kind),
      row = await load(auth, spec, id, version);
    const caps = capabilities(auth, spec, row);
    if (action === "Comment") {
      if (!caps.commentable) throw forbidden();
      if (!note) throw badRequest("A comment is required.");
    } else if (action === "Archive" || action === "Restore") {
      if (!caps.archivable || row.archived === (action === "Archive")) throw forbidden();
      row.archived = !row.archived;
    } else {
      if (!caps.actions.includes(action)) throw forbidden("This action is not available at this stage.");
      if (action === "Submit") {
        const rule = p.rules.find((r) => r.kind === kind);
        row.reviewers = [...(rule?.roles ?? defaultRoute[spec.area])];
        if (rule?.extra && Number.isFinite(row.totalMinor) && row.totalMinor >= rule.threshold * 100)
          row.reviewers.push(rule.extra);
        row.stage = 0;
        row.decisions = [];
        row.state = "In review";
      } else if (action === "Withdraw") {
        row.state = "Draft";
        row.reviewers = [];
      } else if (action === "Reject") {
        if (!note) throw badRequest("Include a reason for rejection.");
        row.state = "Rejected";
      } else if (action === "Approve") {
        row.decisions.push(auth.user._id);
        row.stage += 1;
        if (row.stage === row.reviewers.length) row.state = "Approved";
      } else {
        if (action === "Assigned" && !row.assignee) throw badRequest("Choose an assignee first.");
        row.state = action;
      }
    }
    return persist(auth, spec, row, action, note);
  });
export async function inbox(auth) {
  const filter = { recipient: auth.user._id };
  const items = await Notice.find(filter).sort({ createdAt: -1 }).limit(50).lean();
  return {
    items: items.map(({ _id, kind, record, message, readAt, createdAt }) => ({
      id: _id,
      kind,
      record,
      message,
      readAt,
      createdAt,
    })),
    unread: await Notice.countDocuments({ ...filter, readAt: null }),
  };
}
export const read = (auth, id) =>
  Notice.updateMany(
    { recipient: auth.user._id, readAt: null, ...(id ? { _id: id } : {}) },
    { $set: { readAt: new Date() } },
  );
export const attach = (auth, kind, id, { version, name }, buffer) =>
  withTransaction(async () => {
    const spec = definition(auth, await preferences(), kind);
    const row = await load(auth, spec, id, version);
    if (!capabilities(auth, spec, row).editable) throw forbidden();
    if (!Buffer.isBuffer(buffer) || !buffer.length) throw badRequest("Select a non-empty file.");
    row.attachment = { name, size: buffer.length, content: buffer };
    return persist(auth, spec, row, "Attachment updated");
  });
export async function download(auth, kind, id) {
  const row = await load(auth, definition(auth, await preferences(), kind), id, undefined, true);
  if (!row.attachment?.content) throw notFound("Attachment not found");
  return row.attachment;
}
