# Kaiketsu frontend

Angular 21 (standalone, zoneless, signals) + PrimeNG 21 (Aura theme, indigo primary).
Talks only to the Kaiketsu API; every permission is enforced there, and the UI just mirrors it.

## Run it

```bash
npm install
npm start          # http://localhost:4200, proxies /api to http://localhost:5000
npm run test:ci    # unit tests (Vitest), once
npm test           # unit tests in watch mode
npm run build      # production build in dist/
```

Start the backend first (`kaiketsu-backend`, `npm run dev`). Invitation and password-reset
emails are printed in the backend console in development: open the link from there.

Needs Node 20.19+ (Angular 22 would need Node 22, so the project stays on Angular 21 for now).

## Screens (Phase 1: Foundation)

| Route | Screen | Shown to |
|---|---|---|
| `/login`, `/register`, `/forgot-password` | Sign in, register a company (signs the admin straight in), request a reset link | signed out |
| `/reset-password?token=`, `/accept-invite?token=` | Set a password from an email link | anyone |
| `/` | Dashboard: headcount, setup checklist, recent activity, own profile | signed in |
| `/users`, `/users/:id` | People directory (search, filters, paging, sorting), invite; profile, status, roles, manager, archive, per-person history | `users.read` (team or company) |
| `/roles`, `/roles/new`, `/roles/:id` | Roles; editor with a permission × scope matrix; duplicate a system role | `roles.read` / `roles.manage` |
| `/company` | Company profile, address and policies (time zone, currency, fiscal year, working days, date format) | `company.read` / `company.update` |
| `/audit-log` | Filterable audit trail with before/after diffs | `audit.read` |
| `/account` | Own profile, change password, sign out everywhere, sign-in history | signed in |

## Structure

```
src/app/
  core/
    api/       ApiService (unwraps the API envelope), ApiError, error interceptor
    auth/      AuthService (session), auth interceptor, guards, models and permission helpers
    ui/        NotifyService (toasts, confirmations), theme (light/dark), page titles
  layouts/     auth layout (public pages), shell layout (sidebar, top bar), navigation
  shared/      field errors, avatars, status tags, user picker, *kaiCan directive, kaiDate pipe, form helpers
  modules/     one folder per business area: auth, dashboard, users, roles, company, audit, account, errors
```

A new business module (departments, attendance, ...) gets a folder under `modules/` with its
service and pages, a lazy route in `app.routes.ts` with a `permissionGuard`, and a menu entry
in `layouts/navigation.ts`.

## How sessions work

- **Access token** (15 min) is kept in memory only, never in `localStorage`, and sent as a
  Bearer header by `authInterceptor`.
- **Refresh token** is an httpOnly, `SameSite=Strict` cookie scoped to `/api/v1/auth`. On start
  the app calls `/auth/refresh` to resume the session.
- On a 401 the interceptor refreshes once and retries. The backend **rotates** refresh tokens and
  revokes the whole session if an old one is reused, so refreshes never overlap: concurrent 401s
  in a tab share one refresh, and tabs queue on a Web Lock (`navigator.locks`).
- A rejected refresh ends the session (back to sign-in, with a return URL). A network error or
  rate limit does not.
- Signing out in one tab signs out every tab (`BroadcastChannel`).

The app expects the API on the **same origin** (`/api/v1`): the dev server proxies it
(`proxy.conf.json`); in production serve `dist/` and the API behind one host (for example a
reverse proxy routing `/api` to Node). To use another origin instead, provide `API_URL`
(`core/api/api.config.ts`) and add that origin to the backend's `CORS_ORIGINS`; the cookie's
`SameSite=Strict` then requires both to be on the same site.

## Conventions

- Components are standalone and `OnPush`; state lives in signals.
- Feature services return typed data; components never call `HttpClient` directly.
- Every failed call is an `ApiError` with the backend's `code`, `message`, field `details` and
  `requestId`. Forms show field errors next to the field (`applyServerErrors`); other errors
  go to a toast that includes the request id.
- Edits to roles and company settings send the `version` they read; a 409 shows a
  "changed by someone else, reload" notice instead of overwriting.
- Dates are shown in the company's date format and time zone (`kaiDate` pipe).
