// Permission catalog.
//
// A grant is "<permission>:<scope>", e.g. "users.read:team". The scope says WHOSE
// records the permission covers:
//   own        - only records about / owned by the user
//   team       - the user and the people who report to them
//   company    - everyone in the company
// (A "department" scope slots in between team and company when the Department
// module lands.)
//
// Permissions without a meaningful scope (e.g. roles.manage) are always "company".

export const Scopes = Object.freeze({ OWN: "own", TEAM: "team", COMPANY: "company" });
export const SCOPE_RANK = Object.freeze({ own: 1, team: 2, company: 3 });

export const PERMISSIONS = Object.freeze({
  "company.read": { description: "View company profile and settings", scopes: ["company"] },
  "company.update": { description: "Edit company profile and settings", scopes: ["company"] },

  "users.read": { description: "View user accounts", scopes: ["own", "team", "company"] },
  "users.update": { description: "Edit user profile details", scopes: ["own", "team", "company"] },
  "users.invite": { description: "Invite new users", scopes: ["company"] },
  "users.manage": {
    description: "Change status, roles, and reporting manager; archive users",
    scopes: ["company"],
  },

  "roles.read": { description: "View roles and permissions", scopes: ["company"] },
  "roles.manage": { description: "Create, edit and delete custom roles", scopes: ["company"] },

  "audit.read": { description: "View the audit log", scopes: ["company"] },
});

export const isValidGrant = (grant) => {
  const [permission, scope] = grant.split(":");
  return Boolean(PERMISSIONS[permission]?.scopes.includes(scope));
};

// ["users.read:team", "users.read:own", "audit.read:company"]
//   -> { "users.read": "team", "audit.read": "company" }   (widest scope wins)
export const resolvePermissions = (grants) => {
  const resolved = {};
  for (const grant of grants) {
    const [permission, scope] = grant.split(":");
    if (!PERMISSIONS[permission]) continue;
    if (!resolved[permission] || SCOPE_RANK[scope] > SCOPE_RANK[resolved[permission]]) {
      resolved[permission] = scope;
    }
  }
  return resolved;
};

// True when `held` (a resolved map) covers every grant in `grants`.
// Used to stop users handing out more access than they have themselves.
export const coversGrants = (held, grants) =>
  grants.every((grant) => {
    const [permission, scope] = grant.split(":");
    return held[permission] && SCOPE_RANK[held[permission]] >= SCOPE_RANK[scope];
  });

const ALL_COMPANY_GRANTS = Object.entries(PERMISSIONS).map(
  ([permission, { scopes }]) => `${permission}:${scopes.at(-1)}`,
);

// Roles every new company starts with. System roles cannot be edited or deleted;
// companies add their own custom roles alongside them.
export const SYSTEM_ROLES = Object.freeze([
  {
    key: "ADMIN",
    name: "Company Administrator",
    description: "Full access to the company",
    permissions: ALL_COMPANY_GRANTS,
  },
  {
    key: "HR",
    name: "HR Administrator",
    description: "Manages employees and onboarding",
    permissions: [
      "company.read:company",
      "users.read:company",
      "users.update:company",
      "users.invite:company",
      "roles.read:company",
    ],
  },
  {
    key: "FINANCE",
    name: "Finance Manager",
    description: "Manages finance; can view the employee directory",
    permissions: ["company.read:company", "users.read:company", "users.update:own"],
  },
  {
    key: "MANAGER",
    name: "Manager",
    description: "Manages a team of direct reports",
    permissions: ["company.read:company", "users.read:team", "users.update:own"],
  },
  {
    key: "EMPLOYEE",
    name: "Employee",
    description: "Standard employee access",
    permissions: ["company.read:company", "users.read:own", "users.update:own"],
  },
]);

export const SYSTEM_ROLE_KEYS = SYSTEM_ROLES.map((role) => role.key);
