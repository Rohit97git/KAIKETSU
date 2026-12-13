import { conflict, forbidden, notFound, badRequest } from "../../core/errors.js";
import { withTransaction } from "../../core/transaction.js";
import auditService from "../audit/audit.service.js";
import User from "../users/user.model.js";
import { PERMISSIONS, SYSTEM_ROLES, coversGrants } from "./permissions.js";
import Role from "./role.model.js";

export const toRoleResponse = (role, userCount) => ({
  id: role._id,
  key: role.key,
  name: role.name,
  description: role.description,
  permissions: role.permissions,
  isSystem: role.isSystem,
  ...(userCount !== undefined && { userCount }),
  version: role.__v,
  createdAt: role.createdAt,
  updatedAt: role.updatedAt,
});

const roleSnapshot = (role) => ({ key: role.key, name: role.name, permissions: role.permissions });

// Called when a company registers (inside its transaction and tenant context).
const seedSystemRoles = async () => {
  const roles = {};
  for (const definition of SYSTEM_ROLES) {
    roles[definition.key] = await Role.create({ ...definition, isSystem: true });
  }
  return roles;
};

const listPermissions = () =>
  Object.entries(PERMISSIONS).map(([key, { description, scopes }]) => ({ key, description, scopes }));

const summaries = new Map();
function directoryEntry(role, count) {
  const key = JSON.stringify([String(role.company), role.key, role.__v]);
  if (!summaries.has(key)) {
    if (summaries.size >= 128) summaries.delete(summaries.keys().next().value);
    const { id, name, description } = toRoleResponse(role);
    summaries.set(key, { id, name, description });
  }
  return { ...toRoleResponse(role, count), ...summaries.get(key) };
}

const listRoles = async () => {
  const [roles, counts] = await Promise.all([
    Role.find().sort({ isSystem: -1, name: 1 }),
    User.aggregate([{ $unwind: "$roles" }, { $group: { _id: "$roles", count: { $sum: 1 } } }]),
  ]);
  const countByRole = new Map(counts.map((c) => [String(c._id), c.count]));
  return roles.map((role) => directoryEntry(role, countByRole.get(role._id) ?? 0));
};

const findRole = async (roleId) => {
  const role = await Role.findById(roleId);
  if (!role) throw notFound("Role not found");
  return role;
};

const getRole = async (roleId) => toRoleResponse(await findRole(roleId));

// Nobody can create or edit a role that grants more than they hold themselves,
// otherwise roles.manage would be a path to full admin.
const assertCanGrant = (auth, grants) => {
  if (!coversGrants(auth.permissions, grants)) {
    throw forbidden("You cannot grant permissions that you do not have yourself");
  }
};

const createRole = async (auth, { key, name, description, permissions }) => {
  const grants = [...new Set(permissions)];
  assertCanGrant(auth, grants);

  if (await Role.exists({ key })) {
    throw conflict(`A role with key ${key} already exists`);
  }

  return withTransaction(async () => {
    const role = await Role.create({ key, name, description, permissions: grants, isSystem: false });
    await auditService.record({
      action: "role.created",
      entityType: "Role",
      entityId: role._id,
      after: roleSnapshot(role),
    });
    return toRoleResponse(role, 0);
  });
};

// `version` is the value the client last read. If someone else saved the role
// since, the update is refused instead of silently overwriting their change.
const updateRole = async (auth, roleId, { version, ...changes }) => {
  return withTransaction(async () => {
    const role = await findRole(roleId);
    if (role.isSystem) throw forbidden("System roles cannot be edited. Create a custom role instead.");
    if (role.__v !== version) {
      throw conflict("This role was changed by someone else. Reload it and try again.", "CONCURRENT_MODIFICATION");
    }

    const before = roleSnapshot(role);
    if (changes.permissions) {
      changes.permissions = [...new Set(changes.permissions)];
      assertCanGrant(auth, changes.permissions);
    }
    Object.assign(role, changes);
    role.increment(); // bump __v even when only scalar fields changed
    await role.save();

    await auditService.record({
      action: "role.updated",
      entityType: "Role",
      entityId: role._id,
      before,
      after: roleSnapshot(role),
    });
    return toRoleResponse(role);
  });
};

const deleteRole = async (auth, roleId) => {
  return withTransaction(async () => {
    const role = await findRole(roleId);
    if (role.isSystem) throw forbidden("System roles cannot be deleted");

    const assigned = await User.countDocuments({ roles: role._id }).setOptions({ withDeleted: true });
    if (assigned > 0) {
      throw conflict(`This role is assigned to ${assigned} user(s). Reassign them first.`);
    }

    await Role.deleteOne({ _id: role._id });
    await auditService.record({
      action: "role.deleted",
      entityType: "Role",
      entityId: role._id,
      before: roleSnapshot(role),
    });
  });
};

// Loads and checks role ids supplied by a client.
const findRolesByIds = async (roleIds) => {
  const unique = [...new Set(roleIds.map(String))];
  const roles = await Role.find({ _id: { $in: unique } });
  if (roles.length !== unique.length) {
    throw badRequest("One or more roles do not exist");
  }
  return roles;
};

export default {
  seedSystemRoles,
  listPermissions,
  listRoles,
  getRole,
  createRole,
  updateRole,
  deleteRole,
  findRolesByIds,
  assertCanGrant,
};
