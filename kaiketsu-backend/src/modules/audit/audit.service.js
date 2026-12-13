import { getContext } from "../../core/context.js";
import { buildSort, escapeRegex, paginate } from "../../core/pagination.js";
import AuditLog from "./auditLog.model.js";

// Records who did what, to which record, with before/after snapshots.
// Pass only safe snapshots (never passwords or tokens).
// Runs inside the caller's transaction, so the entry commits or rolls back with the change.
const record = async ({ action, entityType, entityId = null, before = null, after = null, metadata = null, actor }) => {
  const ctx = getContext() ?? {};
  await AuditLog.create({
    action,
    entityType,
    entityId,
    actor: actor ?? ctx.userId ?? null,
    before,
    after,
    metadata,
    requestId: ctx.requestId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
  });
};

const toAuditResponse = (entry) => ({
  id: entry._id,
  action: entry.action,
  entityType: entry.entityType,
  entityId: entry.entityId,
  actor: entry.actor,
  before: entry.before,
  after: entry.after,
  metadata: entry.metadata,
  requestId: entry.requestId,
  ip: entry.ip,
  createdAt: entry.createdAt,
});

const list = async (query) => {
  const filter = {};
  if (query.action) filter.action = new RegExp(`^${escapeRegex(query.action)}$`);
  if (query.entityType) filter.entityType = query.entityType;
  if (query.entityId) filter.entityId = query.entityId;
  if (query.actor) filter.actor = query.actor;
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) filter.createdAt.$gte = query.from;
    if (query.to) filter.createdAt.$lte = query.to;
  }

  return paginate(
    AuditLog,
    filter,
    { page: query.page, limit: query.limit, sort: buildSort(query.sort, ["createdAt", "action"]) },
    toAuditResponse,
  );
};

export default { record, list };
