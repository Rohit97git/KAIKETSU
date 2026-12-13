# KAIKETSU (解決)

An enterprise operating platform for IT companies: people, projects, clients, finance and decisions in one system.

**Stack:** Angular + PrimeNG · Node.js + Express 5 · MongoDB + Mongoose · modular monolith

**Modules (roadmap):** Foundation · HR Management · Workflow Management · CRM · Project Management ·
Finance · Service Management · Recruitment · Analytics · AI Assistant

## Frontend quick start

```bash
cd kaiketsu-frontend
npm install
npm start                   # http://localhost:4200 (proxies /api to the backend on :5000)
npm run test:ci             # unit tests
```

Angular 21 + PrimeNG 21. Screens for the Foundation phase: sign-in, company registration,
password reset, invitation acceptance, dashboard, people, roles & permissions, company settings,
audit log and "My account". See [kaiketsu-frontend/README.md](kaiketsu-frontend/README.md) for the
structure and how sessions and permissions work in the UI.

## Backend quick start

```bash
cd kaiketsu-backend
npm install
cp .env.example .env        # set MONGO_URI and JWT_SECRET
npm run dev                 # http://localhost:5000/api/health
npm test                    # API tests on an in-memory MongoDB replica set
npm run lint
```

### Enable transactions (recommended)

Multi-step operations (company registration, role changes, password resets) run in a MongoDB
transaction when the server supports it. A standalone `mongod` does not, and the API logs a warning at startup.
To turn a local Windows install into a single-node replica set:

1. Edit `C:\Program Files\MongoDB\Server\<version>\bin\mongod.cfg` and add:
   ```yaml
   replication:
     replSetName: rs0
   ```
2. Restart the **MongoDB** Windows service.
3. Run once: `mongosh --eval "rs.initiate()"`
4. Set `MONGO_URI=mongodb://127.0.0.1:27017/kaiketsu?replicaSet=rs0`

## Backend architecture

```
src/
  config/          env (validated at startup), database
  core/            cross-cutting building blocks
    context.js       per-request AsyncLocalStorage (requestId, tenant, user)
    errors.js        AppError + machine-readable error codes
    transaction.js   withTransaction(): uses transactions when available
    plugins/         tenant (company isolation), softDelete
    logger.js, mailer.js, pagination.js, response.js, validators.js, crypto.js
  middleware/      requestContext, authenticate, authorize, validate, rateLimit, errorHandler
  modules/         one folder per business area
    auth/            login, refresh rotation, invites, password reset, login history
    users/           directory, invites, status, roles, reporting lines
    rbac/            permission catalog, system + custom roles
    companies/       company profile and settings
    audit/           append-only audit log
    counters/        per-company sequences (EMP-0001, ...)
scripts/           data migrations
tests/             Vitest + Supertest API tests
```

Each module has `*.routes.js` (endpoints + middleware) → `*.controller.js` (HTTP in/out) →
`*.service.js` (business rules, transactions, audit) → `*.model.js` (Mongoose schema).

### Foundation guarantees

| Concern | How it is enforced |
|---|---|
| **Company data isolation** | The `tenant` plugin adds `company = <current tenant>` to every query, aggregate and save. A query with no tenant context **throws** (fail closed). Tested in `tests/tenant-isolation.test.js`. |
| **Permissions** | `requirePermission("users.read")` checks the user's roles. Roles are data, per company; companies can add custom roles. |
| **Data scopes** | Each grant has a scope (`own`, `team`, `company`), e.g. a Manager has `users.read:team` and sees only direct reports. |
| **No privilege escalation** | Nobody can grant, or manage someone with, more access than they hold. The last active administrator cannot be removed. |
| **Sessions** | 15-min access JWT + rotating refresh token in an httpOnly cookie, with reuse detection. Password change, suspension and "log out everywhere" revoke all tokens immediately (`tokenVersion`). |
| **Brute force** | Per-IP rate limits on auth routes + per-account lockout after 5 failures. Login history kept for 180 days. |
| **Onboarding** | Admin/HR invite by email; the user sets their own password via a one-time hashed link. |
| **Audit trail** | Sensitive changes record actor, before/after, IP and request id. Entries cannot be updated or deleted. |
| **Concurrent edits** | Roles and company settings require the `version` the client read; stale writes get 409. |
| **History** | Users are archived (soft delete), never hard-deleted. |
| **Input** | Every route validates with Zod; unknown fields are stripped (no mass assignment). |
| **HTTP hardening** | helmet, CORS allowlist, body size limits, request ids, structured logs with secrets redacted. |

### Response format

```jsonc
// success
{ "success": true, "message": "User updated", "data": { ... }, "meta": { "pagination": { ... } } }
// error
{ "success": false, "message": "Request validation failed",
  "error": { "code": "VALIDATION_ERROR", "details": [{ "location": "body", "path": "email", "message": "..." }] },
  "requestId": "..." }
```

### API (v1)

| Method | Path | Permission |
|---|---|---|
| POST | `/api/v1/auth/register` | public |
| POST | `/api/v1/auth/login` · `/refresh` · `/logout` | public |
| POST | `/api/v1/auth/forgot-password` · `/reset-password` · `/accept-invite` | public |
| GET | `/api/v1/auth/me` · `/login-history` | signed in |
| POST | `/api/v1/auth/change-password` · `/logout-all` | signed in |
| GET | `/api/v1/users` (`?search=&status=&role=&manager=&page=&limit=&sort=-createdAt`) | `users.read` (scoped) |
| GET / PATCH | `/api/v1/users/:id` | `users.read` / `users.update` (scoped) |
| POST | `/api/v1/users/invite` · `/users/:id/resend-invite` | `users.invite` |
| PATCH | `/api/v1/users/:id/status` · `/users/:id/manager` | `users.manage` |
| PUT | `/api/v1/users/:id/roles` | `users.manage` |
| DELETE | `/api/v1/users/:id` (archive) | `users.manage` |
| GET | `/api/v1/permissions` · `/roles` · `/roles/:id` | `roles.read` |
| POST / PATCH / DELETE | `/api/v1/roles[/:id]` | `roles.manage` |
| GET / PATCH | `/api/v1/companies/me` | `company.read` / `company.update` |
| GET | `/api/v1/audit-logs` | `audit.read` |
| GET | `/api/health` (liveness) · `/api/ready` (database) | public |

In development, invitation and password-reset emails are printed to the server console
(real email delivery arrives with the Notifications module).

### Adding a module

1. `src/modules/<name>/` with model, service, validation, routes.
2. Add `schema.plugin(tenantPlugin)` (and `softDeletePlugin` for business records).
3. Add its permissions to `modules/rbac/permissions.js` and to the right system roles.
4. Use `withTransaction` + `auditService.record` for multi-step or sensitive changes.
5. Mount the router in `src/app.js` and add tests, including a cross-company test.

## Departments

Open Organisation → Departments (`/departments`). Company-wide `users.read` allows viewing. Editing also requires `company.update`. Choose active employees, then optionally designate a member as lead. This does not change access grants or reporting lines. Remove someone from their previous department before assigning them elsewhere. Inactive departments retain their members.

Use GET or POST on `/api/v1/departments` and PATCH on `/api/v1/departments/:id`. Send name, active, members (user IDs, maximum 2,000) and lead (member ID or null). Include the returned version on edits. Reload on a stale version. The audit log records department creation and changes.

## Work hub

Open [Work hub](http://localhost:4200/work) after signing in. The usual Angular and Express commands run all modules. Use demo records only. Intentional debugging exercises are included in the main source and builds.

| Area | Workflow |
| --- | --- |
| Tasks | Create a task with a priority, due date and up to 12 checklist items. Complete the checklist before moving to Done. Reopen the task to edit checks. |
| Attendance | Clock in and out once per company day. Close an overnight shift before starting another. |
| Leave | Request up to 90 calendar days. Only scheduled workdays outside the holiday calendar count. Pending and approved workdays cannot overlap another request. Cancel a pending request or have another reviewer decide it. |
| Holidays | Review company dates. Authorized users can add and remove dates. Existing requests retain their submitted calendar. |
| CSV report | Export the current personal or company view, up to 100 shifts, 100 leave requests, 100 holidays and 200 tasks. |

All active users have a personal view. The HR system role and holders of company-wide users.manage can switch to Company records. Assigning tasks via the employee picker also requires company-wide directory access. Reviewers cannot approve their own requests. The current MongoDB deployment determines whether a change and its audit record can commit together.

Both Postman collections include a Work hub folder. Log in, set future dates, then send individual requests. For another employee's pending request, copy its ID and version from Company records into workReviewId and workReviewVersion.

### Debugging checklist

| ID | User report | Expected result |
| --- | --- | --- |
| BUG-25 | Searching for a task with different capitalization misses it. | Matching titles and people appear regardless of case. |
| BUG-26 | An unfinished task due today increases the overdue total. | The total includes only unfinished tasks due before today. |
| BUG-27 | The hours summary misses time on shifts lasting over an hour. | The summary agrees with the sum of completed shift durations. |
| BUG-28 | Approved leave still contributes to the pending total. | Only undecided requests count. |
| BUG-29 | With multiple upcoming holidays, the overview shows a later date first. | The next holiday is the earliest upcoming date. |

## Roadmap

See `ProjectNotes/解決 KAIKETSU.md`. Foundation (auth, company, RBAC, users, audit) is in place,
backend and frontend, including departments. Phase 2 covers HR operations.
