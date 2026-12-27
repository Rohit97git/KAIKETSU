import { z } from "zod";
import { badRequest } from "../../core/errors.js";
import { catalog, reviewRoles } from "./catalog.js";
import { objectId } from "../../core/validators.js";
const version = z.int().nonnegative();
const kind = z.enum([...catalog.keys()]);
const role = z.enum(reviewRoles);
const text = z.string().trim().min(1).max(60);
const approval = z.enum([...catalog.values()].filter((s) => s.approval).map((s) => s.key));
const uniqueKeys = (arr) => new Set(arr).size === arr.length;
export const settings = z.strictObject({
  version,
  name: text,
  color: z.string().regex(/^#[a-fA-F0-9]{6}$/),
  disabled: z.array(kind).max(catalog.size),
  rules: z
    .array(
      z
        .strictObject({
          kind: approval,
          roles: z.array(role).min(1).max(4).refine(uniqueKeys),
          threshold: z.int().nonnegative().max(1000000000),
          extra: role.optional(),
        })
        .refine((r) => !r.extra || !r.roles.includes(r.extra)),
    )
    .max(20)
    .refine((rows) => uniqueKeys(rows.map((r) => r.kind))),
  fields: z
    .array(
      z.strictObject({ kind, key: z.string().regex(/^custom_[a-z0-9_]{1,32}$/), label: text, required: z.boolean() }),
    )
    .max(50)
    .refine((rows) => uniqueKeys(rows.map((r) => r.kind + r.key))),
});
export const rowBody = z.strictObject({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().max(3000).default(""),
  assignee: objectId.nullish(),
  parent: objectId.nullish(),
  values: z.record(z.string(), z.string().max(4000)),
});
export const editBody = rowBody.extend({ version });
export const actionBody = z.strictObject({ version, action: text, note: z.string().trim().max(1500).default("") });
export const listQuery = z.strictObject({
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
  state: text.optional(),
  parent: objectId.optional(),
  sort: z.enum(["updatedAt", "title", "code", "createdAt", "state"]).default("updatedAt"),
  direction: z.enum(["asc", "desc"]).default("desc"),
  view: z.enum(["active", "mine", "archived", "review"]).default("active"),
});
export const refs = { params: z.object({ kind, id: objectId }) };
export const mod = { params: z.object({ kind }) };
export function validateValues(spec, input) {
  const values = {};
  if (Object.keys(input).some((k) => !spec.fields.some((f) => f.key === k)))
    throw badRequest("Unknown field. Refresh this form.");
  for (const f of spec.fields) {
    const raw = input[f.key]?.trim();
    if (!raw && !f.required) continue;
    const validator = {
      email: z.email().max(160),
      date: z.iso.date(),
      time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
      money: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/),
      number: z.string().regex(/^\d{1,7}(\.\d{1,2})?$/),
      long: z.string().min(1).max(4000),
      text: z.string().min(1).max(300),
    }[f.type];
    if (f.type === "choice" ? !f.options.includes(raw) : !validator.safeParse(raw).success)
      throw badRequest("Check " + f.label);
    values[f.key] = raw;
  }
  if (values.start && values.start > values.end) throw badRequest("End date must be on or after the start date.");
  if (values.hours !== undefined && (!Number(values.hours) || Number(values.hours) > 24))
    throw badRequest("Enter hours between 0 and 24, excluding zero.");
  if (values.positions !== undefined && (!Number.isInteger(+values.positions) || +values.positions < 1))
    throw badRequest("Use a positive whole number of openings.");
  return values;
}
function minor(value = "0") {
  const [units, fraction = ""] = value.split(".");
  return Number(units) * 100 + Number(fraction.padEnd(2, "0"));
}
export function calculate(values) {
  if (values.base !== undefined) {
    const net = minor(values.base) + minor(values.allowance) - minor(values.deduction);
    if (net < 0) throw badRequest("Deductions exceed earnings.");
    return net;
  }
  return values.amount === undefined ? null : minor(values.amount) + minor(values.tax);
}
