import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { API_URL } from '../api/api.config';
import { ErrorCodes } from '../api/api-error';
import { AuthService } from './auth.service';

// Auth endpoints that take no access token. A 401 from these means "wrong
// credentials" or "no session", never "access token expired".
const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/accept-invite',
];

const errorCode = (error: HttpErrorResponse): string | undefined => error.error?.error?.code;

/**
 * Adds the access token to API calls. On a 401 it refreshes once and retries;
 * if the refresh fails too, the session is over and the user is sent to sign in.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const apiUrl = inject(API_URL);
  if (!req.url.startsWith(apiUrl)) return next(req);

  const auth = inject(AuthService);
  // Needed only when the API is on another origin; harmless when same-origin.
  const base = req.clone({ withCredentials: true });

  if (PUBLIC_AUTH_PATHS.some((path) => req.url === apiUrl + path)) {
    return next(base);
  }

  const withToken = (token: string | null): HttpRequest<unknown> =>
    token ? base.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : base;

  const sentToken = auth.token;

  return next(withToken(sentToken)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse)) return throwError(() => error);

      if (error.status === 403 && errorCode(error) === ErrorCodes.AUTH_COMPANY_INACTIVE) {
        auth.expireSession('company-inactive');
        return throwError(() => error);
      }

      if (error.status !== 401 || !sentToken) return throwError(() => error);

      return from(auth.refreshAfter(sentToken)).pipe(
        switchMap((token) => {
          if (!token) {
            auth.expireSession();
            return throwError(() => error);
          }
          return next(withToken(token));
        }),
      );
    }),
  );
};
