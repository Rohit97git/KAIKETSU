# Using Operations

Sign in at http://localhost:4200/operations. Start in a demo company with the system Administrator role. Create a project with start and end dates. Link a milestone, sprint or bug to that project. Open the board to move a card between allowed stages. Use a record's timeline to read changes and add comments.

## Access and approvals

Administrators manage company-wide settings, enabled modules, workspace name and color, extra text fields and approval routes. HR manages People, Managers manage Delivery and Sales, Finance manages Finance, and Administrators manage Service. Access follows system roles. Shared project records are visible to the company. Keep sensitive data out of shared records.

To verify approvals, configure an expense route with HR first and Finance above a threshold. Use a separate employee login to create and submit a claim. Review it with HR and then Finance if required. Reviewers must be distinct and the author cannot approve. An administrator can stand in for a reviewer. Refresh and compare changes after a version conflict.

Use Reports to see counts by stage and totals by currency. CSV import accepts up to 50 records at once. Use the selected module's template and check the preview. Imports create separate records. Check successes before retrying a partial import. Each record supports one attachment up to 2 MiB. Treat files as untrusted. There is no malware scanning.

## API and testing

Both collections in [postman](postman) include Work hub and Operations. Log in before sending examples. Use the frontend collection for the Angular proxy and the API collection for Express. Creating a record stores the kind, ID and version. Read it again after an upload. The configuration example replaces settings on a fresh demo workspace. The [OpenAPI document](operations.openapi.json) describes Operations and session management. Use GET /api/v1/operations/config for the current company's field definitions.

From the backend directory run `npm ci`, `npm run lint` and `npm test`. From the frontend directory run `npm ci`, `npm run test:ci` and `npm run build`. Tests use a disposable MongoDB replica set and may download MongoDB on first use. CI also builds both images.

## Local containers

Use Docker Desktop with Linux containers. Free port 4200 before starting this alternative to the local dev servers. From the repository root in PowerShell run

```powershell
$env:JWT_SECRET = node -p "require('node:crypto').randomBytes(48).toString('hex')"
docker compose up --build
```

Open http://localhost:4200. The database uses a separate named volume with a single replica member. Run `docker compose down` to stop while preserving data. Changing the secret invalidates existing signed tokens. Set SMTP_URL and MAIL_FROM before startup for invitation and reset emails. Production mode suppresses token logging and uses secure cookies. Use HTTPS for deployment.

The Compose network uses an unauthenticated local MongoDB instance with no published database port. Use authenticated MongoDB, TLS, a persistent secret store and tested backups before deployment. Multi-document rollback needs a replica set. Development with standalone MongoDB cannot guarantee it.

## Scope

The 35 modules share a record and workflow system. Salary, payroll, invoices and payments track entered figures. They do not run bank payments or calculate statutory deductions. Shift plans and leave policies are planning records. Work hub maintains actual attendance and leave separately. Reports summarize records in the signed-in user's scope. Email needs an SMTP service. Session revocation is available under My account. Sign in again if an older session expires after the upgrade.
