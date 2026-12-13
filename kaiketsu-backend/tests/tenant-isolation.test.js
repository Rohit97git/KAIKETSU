import { beforeAll, describe, expect, it } from "vitest";
import User from "../src/modules/users/user.model.js";
import { api, auth, createCompany, createUser } from "./helpers.js";

// The most important guarantee of a multi-company product: Company A can never
// read or change Company B's data, whatever ids it sends.
describe("tenant isolation", () => {
  let a;
  let b;
  let userInB;

  beforeAll(async () => {
    a = await createCompany();
    b = await createCompany();
    userInB = await createUser(b);
  });

  it("lists only the caller's own company", async () => {
    const res = await api().get("/api/v1/users").set(auth(a.adminToken));
    expect(res.status).toBe(200);
    const ids = res.body.data.map((user) => user.id);
    expect(ids).toContain(a.admin.id);
    expect(ids).not.toContain(userInB.id);
    expect(ids).not.toContain(b.admin.id);
  });

  it("answers 404 (not 403) for another company's user, so ids cannot be probed", async () => {
    const res = await api().get(`/api/v1/users/${userInB.id}`).set(auth(a.adminToken));
    expect(res.status).toBe(404);
  });

  it("cannot modify another company's user through any endpoint", async () => {
    const token = auth(a.adminToken);
    const attempts = await Promise.all([
      api().patch(`/api/v1/users/${userInB.id}`).set(token).send({ firstName: "Hacked" }),
      api().patch(`/api/v1/users/${userInB.id}/status`).set(token).send({ status: "Suspended" }),
      api().put(`/api/v1/users/${userInB.id}/roles`).set(token).send({ roleIds: [a.roleIds.ADMIN] }),
      api().patch(`/api/v1/users/${userInB.id}/manager`).set(token).send({ managerId: a.admin.id }),
      api().delete(`/api/v1/users/${userInB.id}`).set(token),
    ]);
    for (const res of attempts) expect(res.status).toBe(404);

    const stillFine = await api().get("/api/v1/auth/me").set(auth(userInB.token));
    expect(stillFine.status).toBe(200);
    expect(stillFine.body.data.user.firstName).toBe("Test");
  });

  it("cannot assign another company's role", async () => {
    const userInA = await createUser(a);
    const res = await api()
      .put(`/api/v1/users/${userInA.id}/roles`)
      .set(auth(a.adminToken))
      .send({ roleIds: [b.roleIds.ADMIN] });
    expect(res.status).toBe(400);
  });

  it("cannot make another company's user a manager", async () => {
    const res = await api()
      .post("/api/v1/users/invite")
      .set(auth(a.adminToken))
      .send({ firstName: "X", lastName: "Y", email: `x-${Date.now()}@example.com`, roleIds: [a.roleIds.EMPLOYEE], managerId: b.admin.id });
    expect(res.status).toBe(400);
  });

  it("sees only its own roles and audit log", async () => {
    const roles = await api().get("/api/v1/roles").set(auth(a.adminToken));
    expect(roles.body.data.map((role) => role.id)).not.toContain(b.roleIds.ADMIN);

    const audit = await api().get("/api/v1/audit-logs?limit=100").set(auth(a.adminToken));
    expect(audit.body.data.length).toBeGreaterThan(0);
    expect(audit.body.data.map((entry) => entry.entityId)).not.toContain(b.company.id);
  });

  it("refuses database queries that have no company context (fail closed)", async () => {
    await expect(User.find({})).rejects.toMatchObject({ code: "TENANT_CONTEXT_MISSING" });
  });
});
