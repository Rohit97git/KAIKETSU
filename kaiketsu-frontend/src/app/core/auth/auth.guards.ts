import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Permission, Scope } from './auth.models';
import { AuthService } from './auth.service';

/**
 * Route guards only shape the UI. The backend enforces every permission on
 * every request; these just keep people away from screens that would 403.
 */

/** Signed-in area. Unauthenticated visitors go to /login and come back afterwards. */
export const authGuard: CanActivateFn = (route, state) => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true;
  return inject(Router).createUrlTree(['/login'], {
    queryParams: state.url && state.url !== '/' ? { returnUrl: state.url } : {},
  });
};

/** Login, registration and similar: pointless once signed in. */
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isAuthenticated() ? inject(Router).createUrlTree(['/']) : true;
};

/** Usage: canActivate: [permissionGuard('users.read')] or permissionGuard('users.read', 'company'). */
export const permissionGuard =
  (permission: Permission, minScope: Scope = 'own'): CanActivateFn =>
  () => {
    const auth = inject(AuthService);
    return auth.can(permission, minScope) ? true : inject(Router).createUrlTree(['/access-denied']);
  };
