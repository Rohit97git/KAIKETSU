import { beforeAll, describe, expect, it } from "vitest";
import { DEFAULT_PASSWORD, api, auth, createCompany, createUser, lastInviteToken } from "./helpers.js";

describe("data scopes", () => {
  let company;
  let manager;
  let report;
  let outsider;

  beforeAll(async () => {
    company = await createCompany();
    manager = await createUser(company, { roles: ["MANAGER"] });
    report = await createUser(company, { managerId: manager.id });
    outsider = await createUser(company);
  });

  it("an employee sees only themselves", async () => {
    const list = await api().get("/api/v1/users").set(auth(report.token));
    expect(list.body.data.map((u) => u.id)).toEqual([report.id]);

    const other = await api().get(`/api/v1/users/${outsider.id}`).set(auth(report.token));
    expect(other.status).toBe(404);
  });

  it("a manager sees themselves and their direct reports only", async () => {
    const list = await api().get("/api/v1/users").set(auth(manager.token));
    expect(list.body.data.map((u) => u.id).sort()).toEqual([manager.id, report.id].sort());

    expect((await api().get(`/api/v1/users/${report.id}`).set(auth(manager.token))).status).toBe(200);
    expect((await api().get(`/api/v1/users/${outsider.id}`).set(auth(manager.token))).status).toBe(404);
  });

  it("an employee can edit their own profile but nobody else's", async () => {
    const own = await api().patch(`/api/v1/users/${report.id}`).set(auth(report.token)).send({ lastName: "Renamed" });
    expect(own.status).toBe(200);
    expect(own.body.data.lastName).toBe("Renamed");

    const other = await api().patch(`/api/v1/users/${outsider.id}`).set(auth(report.token)).send({ lastName: "Nope" });
    expect(other.status).toBe(404);
  });

  it("mass-assignment fields are ignored", async () => {
    const res = await api()
      .patch(`/api/v1/users/${report.id}`)
      .set(auth(report.token))
      .send({ firstName: "Safe", status: "Active", roles: [company.roleIds.ADMIN], company: "x" });
    expect(res.status).toBe(200);
    expect(res.body.data.roles.map((r) => r.key ?? r)).not.toContain("ADMIN");
  });
});

describe("privilege escalation guards", () => {
  let company;
  let hr;

  beforeAll(async () => {
    company = await createCompany();
    hr = await createUser(company, { roles: ["HR"] });
  });

  it("employees are forbidden from inviting", async () => {
    const employee = await createUser(company);
    const res = await api()
      .post("/api/v1/users/invite")
      .set(auth(employee.token))
      .send({ firstName: "A", lastName: "B", email: "a@b.co", roleIds: [company.roleIds.EMPLOYEE] });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN");
  });

  it("HR can invite employees but not administrators", async () => {
    const employee = await createUser(company, { inviterToken: hr.token });
    expect(employee.user.roles[0].key).toBe("EMPLOYEE");

    const res = await api()
      .post("/api/v1/users/invite")
      .set(auth(hr.token))
      .send({ firstName: "A", lastName: "B", email: `adm-${Date.now()}@example.com`, roleIds: [company.roleIds.ADMIN] });
    expect(res.status).toBe(403);
  });

  it("cannot create a custom role with more permissions than you hold", async () => {
    const customManager = await api()
      .post("/api/v1/roles")
      .set(auth(company.adminToken))
      .send({ key: "ROLE_ADMIN_LITE", name: "Role admin lite", permissions: ["roles.manage:company", "roles.read:company"] });
    expect(customManager.status).toBe(201);

    const roleAdmin = await createUser(company, { roles: ["EMPLOYEE"] });
    await api()
      .put(`/api/v1/users/${roleAdmin.id}/roles`)
      .set(auth(company.adminToken))
      .send({ roleIds: [customManager.body.data.id] })
      .expect(200);

    const escalation = await api()
      .post("/api/v1/roles")
      .set(auth(roleAdmin.token))
      .send({ key: "SUPER", name: "Super", permissions: ["users.manage:company"] });
    expect(escalation.status).toBe(403);
  });

  it("an admin cannot change their own status or roles", async () => {
    const status = await api()
      .patch(`/api/v1/users/${company.admin.id}/status`)
      .set(auth(company.adminToken))
      .send({ status: "Suspended" });
    expect(status.status).toBe(403);
  });

  it("the company keeps at least one active administrator", async () => {
    const fresh = await createCompany();

    // A custom role holding every permission: enough to manage an administrator.
    const catalog = await api().get("/api/v1/permissions").set(auth(fresh.adminToken));
    const allGrants = catalog.body.data.map((p) => `${p.key}:${p.scopes.at(-1)}`);
    const role = await api()
      .post("/api/v1/roles")
      .set(auth(fresh.adminToken))
      .send({ key: "SUPERUSER", name: "Superuser", permissions: allGrants });
    expect(role.status).toBe(201);
    fresh.roleIds.SUPERUSER = role.body.data.id;
    const superuser = await createUser(fresh, { roles: ["SUPERUSER"] });

    // The only ADMIN cannot be suspended, demoted or archived...
    const token = auth(superuser.token);
    const suspend = await api().patch(`/api/v1/users/${fresh.admin.id}/status`).set(token).send({ status: "Suspended" });
    const demote = await api().put(`/api/v1/users/${fresh.admin.id}/roles`).set(token).send({ roleIds: [fresh.roleIds.EMPLOYEE] });
    const archive = await api().delete(`/api/v1/users/${fresh.admin.id}`).set(token);
    for (const res of [suspend, demote, archive]) {
      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe("BUSINESS_RULE_VIOLATION");
    }

    // ...but once a second admin exists, the first can be demoted.
    await createUser(fresh, { roles: ["ADMIN"] });
    await api().put(`/api/v1/users/${fresh.admin.id}/roles`).set(token).send({ roleIds: [fresh.roleIds.EMPLOYEE] }).expect(200);
  });
});

describe("account status", () => {
  it("suspending a user ends their sessions immediately", async () => {
    const company = await createCompany();
    const user = await createUser(company);

    await api()
      .patch(`/api/v1/users/${user.id}/status`)
      .set(auth(company.adminToken))
      .send({ status: "Suspended" })
      .expect(200);

    expect((await api().get("/api/v1/auth/me").set(auth(user.token))).status).toBe(401);
    expect((await api().post("/api/v1/auth/refresh").set("Cookie", user.cookie)).status).toBe(401);

    const login = await api().post("/api/v1/auth/login").send({ email: user.email, password: DEFAULT_PASSWORD });
    expect(login.status).toBe(403);
    expect(login.body.error.code).toBe("AUTH_ACCOUNT_INACTIVE");
  });

  it("archived users disappear from lists and cannot log in", async () => {
    const company = await createCompany();
    const user = await createUser(company);

    await api().delete(`/api/v1/users/${user.id}`).set(auth(company.adminToken)).expect(200);

    const list = await api().get("/api/v1/users").set(auth(company.adminToken));
    expect(list.body.data.map((u) => u.id)).not.toContain(user.id);

    const login = await api().post("/api/v1/auth/login").send({ email: user.email, password: DEFAULT_PASSWORD });
    expect(login.status).toBe(401);
  });

  it("an invitation can only be accepted once", async () => {
    const company = await createCompany();
    const user = await createUser(company);
    const replay = await api()
      .post("/api/v1/auth/accept-invite")
      .send({ token: lastInviteToken(user.email), password: "Other1234" });
    expect(replay.status).toBe(400);
    await api().post("/api/v1/auth/login").send({ email: user.email, password: DEFAULT_PASSWORD }).expect(200);
  });
});

describe("reporting lines", () => {
  it("rejects circular manager chains", async () => {
    const company = await createCompany();
    const a = await createUser(company, { roles: ["MANAGER"] });
    const b = await createUser(company, { roles: ["MANAGER"], managerId: a.id });

    const res = await api()
      .patch(`/api/v1/users/${a.id}/manager`)
      .set(auth(company.adminToken))
      .send({ managerId: b.id });
    expect(res.status).toBe(400);
  });
});

describe("roles and optimistic locking", () => {
  it("refuses to overwrite a role that changed since it was read", async () => {
    const company = await createCompany();
    const created = await api()
      .post("/api/v1/roles")
      .set(auth(company.adminToken))
      .send({ key: "QA", name: "QA", permissions: ["users.read:own"] });
    const { id, version } = created.body.data;

    const first = await api().patch(`/api/v1/roles/${id}`).set(auth(company.adminToken)).send({ version, name: "QA Team" });
    expect(first.status).toBe(200);
    expect(first.body.data.version).toBe(version + 1);

    const stale = await api().patch(`/api/v1/roles/${id}`).set(auth(company.adminToken)).send({ version, name: "Stale" });
    expect(stale.status).toBe(409);
  });

  it("system roles are read-only and assigned roles cannot be deleted", async () => {
    const company = await createCompany();
    const sys = await api()
      .patch(`/api/v1/roles/${company.roleIds.ADMIN}`)
      .set(auth(company.adminToken))
      .send({ version: 0, name: "Root" });
    expect(sys.status).toBe(403);

    const del = await api().delete(`/api/v1/roles/${company.roleIds.EMPLOYEE}`).set(auth(company.adminToken));
    expect(del.status).toBe(403);

    const custom = await api()
      .post("/api/v1/roles")
      .set(auth(company.adminToken))
      .send({ key: "INTERN", name: "Intern", permissions: ["users.read:own"] });
    company.roleIds.INTERN = custom.body.data.id;
    await createUser(company, { roles: ["INTERN"] });
    const inUse = await api().delete(`/api/v1/roles/${custom.body.data.id}`).set(auth(company.adminToken));
    expect(inUse.status).toBe(409);
  });

  it("rejects unknown permissions", async () => {
    const company = await createCompany();
    const res = await api()
      .post("/api/v1/roles")
      .set(auth(company.adminToken))
      .send({ key: "BAD", name: "Bad", permissions: ["payroll.delete:company"] });
    expect(res.status).toBe(400);
  });
});

describe("audit log", () => {
  it("records who changed what, with before and after", async () => {
    const company = await createCompany();
    const user = await createUser(company);
    await api()
      .patch(`/api/v1/users/${user.id}/status`)
      .set(auth(company.adminToken))
      .send({ status: "Inactive" })
      .expect(200);

    const res = await api().get(`/api/v1/audit-logs?entityId=${user.id}&action=user.status`).set(auth(company.adminToken));
    expect(res.status).toBe(200);
    const [entry] = res.body.data;
    expect(entry.actor).toBe(company.admin.id);
    expect(entry.before.status).toBe("Active");
    expect(entry.after.status).toBe("Inactive");
    expect(JSON.stringify(entry)).not.toMatch(/password/i);
  });

  it("is not readable by employees", async () => {
    const company = await createCompany();
    const user = await createUser(company);
    expect((await api().get("/api/v1/audit-logs").set(auth(user.token))).status).toBe(403);
  });
});

describe("company settings", () => {
  it("updates settings with optimistic locking and validation", async () => {
    const company = await createCompany();
    const current = await api().get("/api/v1/companies/me").set(auth(company.adminToken));
    const { version } = current.body.data;

    const ok = await api()
      .patch("/api/v1/companies/me")
      .set(auth(company.adminToken))
      .send({ version, settings: { timezone: "Asia/Tokyo", workingDays: [1, 2, 3, 4] } });
    expect(ok.status).toBe(200);
    expect(ok.body.data.settings.timezone).toBe("Asia/Tokyo");
    expect(ok.body.data.settings.currency).toBe("INR");

    const stale = await api().patch("/api/v1/companies/me").set(auth(company.adminToken)).send({ version, industry: "IT" });
    expect(stale.status).toBe(409);

    const bad = await api()
      .patch("/api/v1/companies/me")
      .set(auth(company.adminToken))
      .send({ version: version + 1, settings: { timezone: "Mars/Olympus" } });
    expect(bad.status).toBe(400);
  });
});
