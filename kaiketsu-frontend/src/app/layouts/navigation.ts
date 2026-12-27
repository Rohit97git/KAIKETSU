import { Permission, PermissionMap, Scope, hasPermission } from '../core/auth/auth.models';

export interface NavItem {
  label: string;
  icon: string;
  route: string;
  exact?: boolean;
  permission?: Permission;
  minScope?: Scope;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

const NAVIGATION: NavGroup[] = [
  {
    label: 'Overview',
    items: [
      { label: 'Dashboard', icon: 'pi pi-home', route: '/', exact: true },
      { label: 'Work hub', icon: 'pi pi-briefcase', route: '/work' },
      { label: 'Operations', icon: 'pi pi-th-large', route: '/operations' },
    ],
  },
  {
    label: 'Organisation',
    items: [
      { label: 'People', icon: 'pi pi-users', route: '/users', permission: 'users.read', minScope: 'team' },
      { label: 'Departments', icon: 'pi pi-sitemap', route: '/departments', permission: 'users.read', minScope: 'company' },
      { label: 'Roles & permissions', icon: 'pi pi-key', route: '/roles', permission: 'roles.read' },
      { label: 'Company', icon: 'pi pi-building', route: '/company', permission: 'company.read' },
    ],
  },
  {
    label: 'Governance',
    items: [{ label: 'Audit log', icon: 'pi pi-history', route: '/audit-log', permission: 'audit.read' }],
  },
  {
    label: 'You',
    items: [{ label: 'My account', icon: 'pi pi-user', route: '/account' }],
  },
];

/** The menu a user sees: items they cannot open are left out, then empty groups. */
export const navigationFor = (permissions: PermissionMap): NavGroup[] =>
  NAVIGATION.map((group) => ({
    ...group,
    items: group.items
      .filter((item) => !item.permission || hasPermission(permissions, item.permission, item.minScope))
      // Someone who only sees their own team gets a menu label that says so.
      .map((item) =>
        item.route === '/users' && permissions['users.read'] === 'team' ? { ...item, label: 'My team' } : item,
      ),
  })).filter((group) => group.items.length > 0);
