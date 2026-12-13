import env from "../../config/env.js";
import { badRequest, businessRule, conflict, forbidden, notFound } from "../../core/errors.js";
import { sendMail } from "../../core/mailer.js";
import { buildSort, escapeRegex } from "../../core/pagination.js";
import { UNSCOPED } from "../../core/plugins/tenant.plugin.js";
import { withTransaction } from "../../core/transaction.js";
import auditService from "../audit/audit.service.js";
import { AUTH_TOKEN_TYPES } from "../auth/auth.models.js";
import authService from "../auth/auth.service.js";
import tokenService from "../auth/token.service.js";
import counterService from "../counters/counter.service.js";
import { coversGrants } from "../rbac/permissions.js";
import rbacService from "../rbac/rbac.service.js";
import Role from "../rbac/role.model.js";
import User from "./user.model.js";
import { toUserAuditSnapshot, toUserResponse } from "./user.mapper.js";

const SORTABLE_FIELDS = ["createdAt", "firstName", "lastName", "email", "employeeCode", "status", "lastLoginAt"];
const MAX_MANAGER_CHAIN = 50;

// Which users a scope reaches. Combined with the tenant plugin's company filter.
const scopeFilter = (scope, actor) => {
  if (scope === "company") return {};
  if (scope === "team") return { $or: [{ _id: actor._id }, { manager: actor._id }] };
  return { _id: actor._id };
};

const findUserInScope = async (auth, scope, userId) => {
  const user = await User.findOne({ $and: [{ _id: userId }, scopeFilter(scope, auth.user)] }).populate("roles", "key name permissions");
  // Out-of-scope and non-existent look identical, so ids cannot be probed.
  if (!user) throw notFound("User not found");
  return user;
};

const assertNotSelf = (auth, userId, action) => {
  if (String(auth.user._id) === String(userId)) {
    throw forbidden(`You cannot ${action} your own account`);
  }
};

// You can only manage people whose access is no greater than your own:
// otherwise an HR user with users.manage could suspend or demote an administrator.
const assertCanManage = (auth, target) => {
  const targetGrants = target.roles.flatMap((role) => role.permissions ?? []);
  if (!coversGrants(auth.permissions, targetGrants)) {
    throw forbidden("You cannot manage a user who has more access than you");
  }
};

// The company must never lose its last active administrator.
const assertKeepsAnAdmin = async (target, { remainsActive, remainsAdmin }) => {
  const adminRole = await Role.findOne({ key: "ADMIN", isSystem: true });
  const targetIsActiveAdmin =
    target.status === "Active" && target.roles.some((role) => String(role._id ?? role) === String(adminRole._id));
  if (!targetIsActiveAdmin || (remainsActive && remainsAdmin)) return;

  const otherAdmins = await User.countDocuments({ _id: { $ne: target._id }, roles: adminRole._id, status: "Active" });
  if (otherAdmins === 0) {
    throw businessRule("The company must keep at least one active administrator");
  }
};

const assertValidManager = async (userId, managerId) => {
  if (!managerId) return;
  if (userId && String(userId) === String(managerId)) {
    throw badRequest("A user cannot be their own manager");
  }

  const manager = await User.findById(managerId);
  if (!manager || ["Left", "Inactive"].includes(manager.status)) {
    throw badRequest("Manager not found or not active");
  }

  // Walk up the chain: assigning B as A's manager must not create A -> B -> ... -> A.
  if (userId) {
    let current = manager;
    for (let depth = 0; current?.manager && depth < MAX_MANAGER_CHAIN; depth += 1) {
      if (String(current.manager) === String(userId)) {
        throw badRequest("This would create a circular reporting line");
      }
      current = await User.findById(current.manager).select("manager");
    }
  }
};

const sendInviteEmail = (user, inviter, token) =>
  sendMail({
    to: user.email,
    subject: "You have been invited to Kaiketsu",
    text:
      `Hi ${user.firstName},\n\n${inviter.firstName} ${inviter.lastName} invited you to join Kaiketsu.\n` +
      `Set your password here (valid for ${env.inviteTtlHours} hours):\n` +
      `${env.frontendUrl}/accept-invite?token=${token}`,
  });

// ---------------------------------------------------------------------------

const listUsers = async (auth, scope, query) => {
  const conditions = [scopeFilter(scope, auth.user)];

  if (query.status) conditions.push({ status: query.status });
  if (query.manager) conditions.push({ manager: query.manager });
  if (query.role) {
    const role = await Role.findOne({ key: query.role });
    conditions.push({ roles: role?._id ?? null });
  }
  if (query.search) {
    const pattern = new RegExp(escapeRegex(query.search));
    conditions.push({
      $or: [{ firstName: pattern }, { lastName: pattern }, { email: pattern }, { employeeCode: pattern }],
    });
  }

  const filter = { $and: conditions };
  const sort = buildSort(query.sort, SORTABLE_FIELDS);
  const [items, total] = await Promise.all([
    User.find(filter)
      .sort(sort)
      .skip(Math.floor((query.page - 1) / 2) * query.limit)
      .limit(query.limit)
      .populate("roles", "key name"),
    User.countDocuments(filter),
  ]);

  return {
    items: items.map((user) => toUserResponse(user)),
    meta: { pagination: { page: query.page, limit: query.limit, total, totalPages: Math.ceil(total / query.limit) } },
  };
};

const getUser = async (auth, scope, userId) => toUserResponse(await findUserInScope(auth, scope, userId));

const persistProfile = (user, changes) =>
  withTransaction(async () => {
    Object.assign(user, changes);
    await user.save();
  });

const updateProfile = async (auth, scope, userId, changes) =>
  withTransaction(async () => {
    const user = await findUserInScope(auth, scope, userId);
    const before = toUserAuditSnapshot(user);
    await persistProfile(user, changes);

    await auditService.record({
      action: "user.updated",
      entityType: "User",
      entityId: user._id,
      before,
      after: toUserAuditSnapshot(user),
    });
    return toUserResponse(user);
  });

const inviteUser = async (auth, { firstName, lastName, email, roleIds, managerId }) => {
  const roles = await rbacService.findRolesByIds(roleIds);
  rbacService.assertCanGrant(auth, roles.flatMap((role) => role.permissions));
  await assertValidManager(null, managerId);

  if (await User.exists({ email }).setOptions({ ...UNSCOPED, withDeleted: true })) {
    throw conflict("A user with this email already exists");
  }

  const { user, token } = await withTransaction(async () => {
    const created = await User.create({
      employeeCode: await counterService.nextCode("employee"),
      firstName,
      lastName,
      email,
      roles: roles.map((role) => role._id),
      manager: managerId ?? null,
      status: "Invited",
    });
    const inviteToken = await authService.createOneTimeToken(
      created,
      AUTH_TOKEN_TYPES.INVITE,
      env.inviteTtlHours * 60 * 60 * 1000,
    );
    await auditService.record({
      action: "user.invited",
      entityType: "User",
      entityId: created._id,
      after: toUserAuditSnapshot(created),
    });
    return { user: created, token: inviteToken };
  });

  // Outside the transaction: an email cannot be rolled back.
  await sendInviteEmail(user, auth.user, token);
  return toUserResponse(user, { roles });
};

const resendInvite = async (auth, userId) => {
  const user = await findUserInScope(auth, "company", userId);
  if (user.status !== "Invited") {
    throw businessRule("Only users who have not accepted their invitation can be re-invited");
  }

  const token = await authService.createOneTimeToken(user, AUTH_TOKEN_TYPES.INVITE, env.inviteTtlHours * 60 * 60 * 1000);
  await auditService.record({ action: "user.invite.resent", entityType: "User", entityId: user._id });
  await sendInviteEmail(user, auth.user, token);
};

// Leaving "Active" ends every session immediately.
const revokeSessions = async (user) => {
  await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 } });
  await tokenService.revokeAllForUser(user._id, "status_changed");
};

const updateStatus = async (auth, userId, status) => {
  assertNotSelf(auth, userId, "change the status of");

  return withTransaction(async () => {
    const user = await findUserInScope(auth, "company", userId);
    assertCanManage(auth, user);
    if (user.status === status) return toUserResponse(user);
    if (user.status === "Invited" && status === "Active") {
      throw businessRule("An invited user becomes active by accepting their invitation");
    }
    await assertKeepsAnAdmin(user, { remainsActive: status === "Active", remainsAdmin: true });

    const before = toUserAuditSnapshot(user);
    user.status = status;
    await user.save();
    if (status !== "Active") await revokeSessions(user);

    await auditService.record({
      action: "user.status.changed",
      entityType: "User",
      entityId: user._id,
      before,
      after: toUserAuditSnapshot(user),
    });
    return toUserResponse(user);
  });
};

// Permissions are loaded on every request, so new roles apply immediately: no need to revoke tokens.
const updateRoles = async (auth, userId, roleIds) => {
  assertNotSelf(auth, userId, "change the roles of");

  return withTransaction(async () => {
    const user = await findUserInScope(auth, "company", userId);
    assertCanManage(auth, user);

    const roles = await rbacService.findRolesByIds(roleIds);
    rbacService.assertCanGrant(auth, roles.flatMap((role) => role.permissions));
    await assertKeepsAnAdmin(user, {
      remainsActive: true,
      remainsAdmin: roles.some((role) => role.key === "ADMIN" && role.isSystem),
    });

    const before = toUserAuditSnapshot(user);
    user.roles = roles.map((role) => role._id);
    await user.save();

    await auditService.record({
      action: "user.roles.changed",
      entityType: "User",
      entityId: user._id,
      before,
      after: toUserAuditSnapshot(user),
    });
    return toUserResponse(user, { roles });
  });
};

const updateManager = async (auth, userId, managerId) =>
  withTransaction(async () => {
    const user = await findUserInScope(auth, "company", userId);
    assertCanManage(auth, user);
    await assertValidManager(user._id, managerId);

    const before = toUserAuditSnapshot(user);
    user.manager = managerId ?? null;
    await user.save();

    await auditService.record({
      action: "user.manager.changed",
      entityType: "User",
      entityId: user._id,
      before,
      after: toUserAuditSnapshot(user),
    });
    return toUserResponse(user);
  });

// Archive, never hard-delete: history (approvals, payroll, audit) still references the user.
const archiveUser = async (auth, userId) => {
  assertNotSelf(auth, userId, "archive");

  await withTransaction(async () => {
    const user = await findUserInScope(auth, "company", userId);
    assertCanManage(auth, user);
    await assertKeepsAnAdmin(user, { remainsActive: false, remainsAdmin: false });

    const before = toUserAuditSnapshot(user);
    // Revoke first: once archived, the soft-delete filter hides the user from updates.
    await revokeSessions(user);
    user.status = "Left";
    await user.softDelete(auth.user._id);

    await auditService.record({ action: "user.archived", entityType: "User", entityId: user._id, before });
  });
};

export default {
  listUsers,
  getUser,
  updateProfile,
  inviteUser,
  resendInvite,
  updateStatus,
  updateRoles,
  updateManager,
  archiveUser,
};
