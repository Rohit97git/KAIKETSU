import { catalog, defaultRoute, transitions } from "./catalog.js";
import { notFound, forbidden } from "../../core/errors.js";
import { Preferences } from "./operations.model.js";

export function rolesOf(auth) {
  return auth.roles.filter((r) => r.isSystem).map((r) => r.key);
}
export function isAdmin(auth) {
  return rolesOf(auth).includes("ADMIN");
}
export function manages(auth, spec) {
  const roles = rolesOf(auth);
  return roles.includes("ADMIN") || defaultRoute[spec.area].some((r) => roles.includes(r));
}
export async function preferences() {
  return (
    (await Preferences.findOne().lean()) ?? {
      disabled: [],
      fields: [],
      rules: [],
      color: "#4f46e5",
      name: "Operations",
      revision: 0,
    }
  );
}
export function definition(auth, prefs, kind) {
  const spec = catalog.get(kind);
  if (!spec || prefs.disabled.includes(kind)) throw notFound("Module unavailable");
  const manager = manages(auth, spec);
  if (!manager && spec.access === "restricted" && !spec.approval) throw forbidden();
  const custom = prefs.fields
    .filter((f) => f.kind === kind)
    .map((f) => ({ key: f.key, label: f.label, type: "text", required: f.required }));
  return {
    ...spec,
    manager,
    create: manager || ["personal", "shared"].includes(spec.access),
    fields: [...spec.fields, ...custom],
  };
}
export function scope(auth, spec) {
  if (spec.manager || spec.access === "shared") return {};
  if (spec.access === "published") return { state: "Published" };
  const branches = [{ owner: auth.user._id }];
  if (spec.access === "personal") branches.push({ assignee: auth.user._id });
  if (spec.approval) branches.push({ state: "In review", reviewers: { $in: rolesOf(auth) } });
  return { $or: branches };
}
export function capabilities(auth, spec, row) {
  const owner = String(row.owner) === auth.user.id;
  const assigned = String(row.assignee) === auth.user.id;
  const writer = spec.manager || owner;
  const reviewer =
    spec.approval &&
    row.state === "In review" &&
    !owner &&
    !row.decisions.some((id) => String(id) === auth.user.id) &&
    (rolesOf(auth).includes(row.reviewers[row.stage]) || isAdmin(auth));
  const locked = spec.approval
    ? ["In review", "Approved"].includes(row.state)
    : ["Paid", "Voided", "Reconciled", "Closed", "Retired", "Signed"].includes(row.state);
  let actions = [];
  if (!row.archived) {
    if (spec.approval) {
      if (owner && !locked) actions.push("Submit");
      if (reviewer) actions.push("Approve", "Reject");
      if (owner && row.state === "In review") actions.push("Withdraw");
    } else if (spec.manager || ((owner || assigned) && spec.access === "shared")) {
      const index = spec.states.indexOf(row.state);
      actions = transitions[spec.key]?.[row.state] ?? spec.states.filter((s, i) => Math.abs(i - index) === 1);
    }
  }
  return {
    actions,
    editable: !row.archived && writer && !locked,
    archivable: spec.manager && !locked,
    commentable: !row.archived && (writer || assigned || reviewer || spec.access === "shared"),
  };
}
