// Mirrors kaiketsu-backend/src/modules/users/user.mapper.js and companies/company.mapper.js.

export type Scope = 'own' | 'team' | 'company';

export const SCOPE_RANK: Record<Scope, number> = { own: 1, team: 2, company: 3 };

/** Permission keys of the backend catalog (modules/rbac/permissions.js). */
export type Permission =
  | 'company.read'
  | 'company.update'
  | 'users.read'
  | 'users.update'
  | 'users.invite'
  | 'users.manage'
  | 'roles.read'
  | 'roles.manage'
  | 'audit.read';

/** Resolved permissions: the widest scope held for each permission. */
export type PermissionMap = Partial<Record<Permission, Scope>>;

export const USER_STATUSES = ['Invited', 'Active', 'Inactive', 'Suspended', 'Left'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export interface RoleSummary {
  id: string;
  key: string;
  name: string;
}

export interface User {
  id: string;
  employeeCode: string | null;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  status: UserStatus;
  manager: string | null;
  roles: RoleSummary[];
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Only on the signed-in user (login, refresh, /auth/me). */
  permissions?: PermissionMap;
}

export type DateFormat = 'DD-MM-YYYY' | 'MM-DD-YYYY' | 'YYYY-MM-DD';

export interface CompanySettings {
  timezone: string;
  currency: string;
  fiscalYearStartMonth: number;
  workingDays: number[];
  dateFormat: DateFormat;
}

export interface CompanyAddress {
  line1?: string;
  line2?: string;
  city?: string;
  state?: string;
  postalCode?: string;
  country?: string;
}

export interface Company {
  id: string;
  companyName: string;
  companyCode: string;
  email: string | null;
  phone: string | null;
  industry: string | null;
  address: CompanyAddress;
  status: 'Active' | 'Inactive' | 'Suspended';
  settings: CompanySettings;
  /** Optimistic-concurrency version: send it back on update. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface Session {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user?: User;
}

export interface Me {
  user: User;
  company: Company;
}

export interface LoginHistoryEntry {
  success: boolean;
  reason: string | null;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
}

export interface RegisterCompanyRequest {
  companyName: string;
  companyCode: string;
  companyEmail?: string;
  companyPhone?: string;
  industry?: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

/** True when `held` grants `permission` with at least `minScope`. */
export const hasPermission = (held: PermissionMap | undefined, permission: Permission, minScope: Scope = 'own'): boolean => {
  const scope = held?.[permission];
  return !!scope && SCOPE_RANK[scope] >= SCOPE_RANK[minScope];
};

/**
 * True when `held` covers every grant ("users.read:team", ...). Mirrors the
 * backend rule that nobody can hand out, or manage someone with, more access
 * than they hold. The UI uses it to disable what the API would refuse anyway.
 */
export const coversGrants = (held: PermissionMap | undefined, grants: string[]): boolean =>
  grants.every((grant) => {
    const [permission, scope] = grant.split(':') as [Permission, Scope];
    return hasPermission(held, permission, scope);
  });
