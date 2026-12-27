import { Routes } from '@angular/router';
import { authGuard, guestGuard, permissionGuard } from './core/auth/auth.guards';
import { AuthLayout } from './layouts/auth-layout';
import { ShellLayout } from './layouts/shell-layout';

// Phase 1 (Foundation) screens. New business modules (departments, HR, projects...)
// add their own lazy-loaded routes under the shell.
export const routes: Routes = [
  // Signed-in application. Listed first: an empty-path parent matches "/" even when
  // none of its children do, so the public layout must not come before it.
  {
    path: '',
    component: ShellLayout,
    canActivate: [authGuard],
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Dashboard',
        loadComponent: () => import('./modules/dashboard/dashboard.page').then((m) => m.DashboardPage),
      },
      {
        path: 'operations',
        title: 'Operations',
        loadComponent: () => import('./modules/operations/operations.page').then((m) => m.OperationsPage),
      },
      {
        path: 'work',
        title: 'Work hub',
        loadComponent: () => import('./modules/work/work.page').then((m) => m.WorkPage),
      },
      {
        path: 'users',
        title: 'People',
        canActivate: [permissionGuard('users.read', 'team')],
        loadComponent: () => import('./modules/users/user-list.page').then((m) => m.UserListPage),
      },
      {
        path: 'users/:id',
        title: 'Person',
        canActivate: [permissionGuard('users.read')],
        loadComponent: () => import('./modules/users/user-detail.page').then((m) => m.UserDetailPage),
      },
      {
        path: 'roles',
        title: 'Roles & permissions',
        canActivate: [permissionGuard('roles.read')],
        loadComponent: () => import('./modules/roles/role-list.page').then((m) => m.RoleListPage),
      },
      {
        path: 'roles/new',
        title: 'New role',
        canActivate: [permissionGuard('roles.manage')],
        loadComponent: () => import('./modules/roles/role-editor.page').then((m) => m.RoleEditorPage),
      },
      {
        path: 'roles/:id',
        title: 'Role',
        canActivate: [permissionGuard('roles.read')],
        loadComponent: () => import('./modules/roles/role-editor.page').then((m) => m.RoleEditorPage),
      },
      {
        path: 'departments',
        title: 'Departments',
        canActivate: [permissionGuard('users.read', 'company')],
        loadComponent: () => import('./modules/departments/departments.page').then((m) => m.DepartmentsPage),
      },
      {
        path: 'company',
        title: 'Company',
        canActivate: [permissionGuard('company.read')],
        loadComponent: () => import('./modules/company/company-settings.page').then((m) => m.CompanySettingsPage),
      },
      {
        path: 'audit-log',
        title: 'Audit log',
        canActivate: [permissionGuard('audit.read')],
        loadComponent: () => import('./modules/audit/audit-log.page').then((m) => m.AuditLogPage),
      },
      {
        path: 'account',
        title: 'My account',
        loadComponent: () => import('./modules/account/account.page').then((m) => m.AccountPage),
      },
      {
        path: 'access-denied',
        title: 'Access denied',
        loadComponent: () => import('./modules/errors/access-denied.page').then((m) => m.AccessDeniedPage),
      },
    ],
  },

  // Public pages, on the split-screen auth layout.
  {
    path: '',
    component: AuthLayout,
    children: [
      {
        path: 'login',
        title: 'Sign in',
        canActivate: [guestGuard],
        loadComponent: () => import('./modules/auth/login.page').then((m) => m.LoginPage),
      },
      {
        path: 'register',
        title: 'Register your company',
        canActivate: [guestGuard],
        loadComponent: () => import('./modules/auth/register.page').then((m) => m.RegisterPage),
      },
      {
        path: 'forgot-password',
        title: 'Forgot password',
        canActivate: [guestGuard],
        loadComponent: () => import('./modules/auth/forgot-password.page').then((m) => m.ForgotPasswordPage),
      },
      // Links from emails: they work whether or not someone is signed in on this browser.
      {
        path: 'reset-password',
        title: 'Reset password',
        data: { mode: 'reset' },
        loadComponent: () => import('./modules/auth/set-password.page').then((m) => m.SetPasswordPage),
      },
      {
        path: 'accept-invite',
        title: 'Accept invitation',
        data: { mode: 'invite' },
        loadComponent: () => import('./modules/auth/set-password.page').then((m) => m.SetPasswordPage),
      },
    ],
  },

  {
    path: '**',
    title: 'Page not found',
    loadComponent: () => import('./modules/errors/not-found.page').then((m) => m.NotFoundPage),
  },
];
