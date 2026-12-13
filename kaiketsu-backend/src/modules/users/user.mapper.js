const toRoleSummary = (role) =>
  role && typeof role === "object" && role.key ? { id: role._id, key: role.key, name: role.name } : role;

// The only user shape ever sent to clients. Password, tokenVersion and lockout
// fields are never included.
export const toUserResponse = (user, { roles, permissions } = {}) => {
  const response = {
    id: user._id,
    employeeCode: user.employeeCode ?? null,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `${user.firstName} ${user.lastName}`,
    email: user.email,
    status: user.status,
    manager: user.manager ?? null,
    roles: (roles ?? user.roles ?? []).map(toRoleSummary),
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
  if (permissions) response.permissions = permissions;
  return response;
};

// What the audit log stores about a user: identifying and access-relevant fields only.
export const toUserAuditSnapshot = (user) => ({
  email: user.email,
  firstName: user.firstName,
  lastName: user.lastName,
  status: user.status,
  manager: user.manager ? String(user.manager) : null,
  roles: (user.roles ?? []).map((role) => String(role._id ?? role)),
});
