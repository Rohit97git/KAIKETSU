import { InjectionToken } from '@angular/core';

/**
 * Base URL of the Kaiketsu API.
 *
 * Relative by default: in development the Angular dev server proxies /api to the
 * backend (proxy.conf.json), and in production the app and the API are served from
 * the same origin. Same-origin keeps the httpOnly refresh cookie (SameSite=Strict,
 * path /api/v1/auth) working without CORS credentials.
 */
export const API_URL = new InjectionToken<string>('API_URL', {
  providedIn: 'root',
  factory: () => '/api/v1',
});
