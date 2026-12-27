import { beforeAll, describe, expect, it } from "vitest";
import {
  DEFAULT_PASSWORD,
  api,
  auth,
  createCompany,
  createUser,
  lastResetToken,
  login,
  refreshCookieFrom,
} from "./helpers.js";

describe("registration", () => {
  it("creates the company, system roles and an admin with an employee code", async () => {
    const company = await createCompany();
    expect(company.admin.employeeCode).toBe("EMP-0001");
    expect(company.admin.roles.map((role) => role.key)).toEqual(["ADMIN"]);
    expect(Object.keys(company.roleIds).sort()).toEqual(["ADMIN", "EMPLOYEE", "FINANCE", "HR", "MANAGER"]);
    expect(company.admin.permissions["users.manage"]).toBe("company");
  });

  it("returns field-level validation errors", async () => {
    const res = await api().post("/api/v1/auth/register").send({ companyName: "X", email: "nope", password: "short" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    const paths = res.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(["companyName", "companyCode", "email", "password", "firstName"]));
  });

  it("rejects a duplicate company code with 409", async () => {
    const company = await createCompany();
    const res = await api().post("/api/v1/auth/register").send({
      companyName: "Another",
      companyCode: company.company.companyCode,
      firstName: "A",
      lastName: "B",
      email: `dup-${Date.now()}@example.com`,
      password: DEFAULT_PASSWORD,
    });
    expect(res.status).toBe(409);
  });
});

describe("login", () => {
  let company;
  beforeAll(async () => {
    company = await createCompany();
  });

  it("sets an httpOnly refresh cookie scoped to the auth path", async () => {
    const res = await api().post("/api/v1/auth/login").send({ email: company.admin.email, password: DEFAULT_PASSWORD });
    expect(res.status).toBe(200);
    const cookie = res.headers["set-cookie"].find((c) => c.startsWith("kaiketsu_rt="));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
    expect(cookie).toMatch(/SameSite=Strict/i);
    expect(res.body.data.user).not.toHaveProperty("password");
  });

  it("gives the same answer for an unknown email and a wrong password", async () => {
    const unknown = await api().post("/api/v1/auth/login").send({ email: "nobody@example.com", password: "x" });
    const wrong = await api().post("/api/v1/auth/login").send({ email: company.admin.email, password: "wrong" });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
    expect(wrong.body.error.code).toBe("AUTH_INVALID_CREDENTIALS");
  });

  it("locks the account after repeated failures, even for the right password", async () => {
    const user = await createUser(company);
    for (let i = 0; i < 5; i += 1) {
      await api().post("/api/v1/auth/login").send({ email: user.email, password: "wrong-password1" });
    }
    const res = await api().post("/api/v1/auth/login").send({ email: user.email, password: DEFAULT_PASSWORD });
    expect(res.status).toBe(423);
    expect(res.body.error.code).toBe("AUTH_ACCOUNT_LOCKED");
  });

  it("records login history for the user", async () => {
    const res = await api().get("/api/v1/auth/login-history").set(auth(company.adminToken));
    expect(res.status).toBe(200);
    expect(res.body.data.some((entry) => entry.success === false)).toBe(true);
    expect(res.body.data.some((entry) => entry.success === true)).toBe(true);
  });
});

describe("refresh token rotation", () => {
  it("rotates the token, and replaying an old one revokes the whole session", async () => {
    const company = await createCompany();
    const first = company.adminCookie;

    const rotated = await api().post("/api/v1/auth/refresh").set("Cookie", first);
    expect(rotated.status).toBe(200);
    expect(rotated.body.data.accessToken).toBeTruthy();
    const second = refreshCookieFrom(rotated);
    expect(second).not.toBe(first);

    // Replay of the first (already used) token: reuse detected.
    const replay = await api().post("/api/v1/auth/refresh").set("Cookie", first);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe("AUTH_REFRESH_INVALID");

    // ...which also killed the legitimate newer token.
    const afterReuse = await api().post("/api/v1/auth/refresh").set("Cookie", second);
    expect(afterReuse.status).toBe(401);
    await api().get("/api/v1/auth/me").set(auth(company.adminToken)).expect(401);
    await api().get("/api/v1/auth/me").set(auth(rotated.body.data.accessToken)).expect(401);

    const fresh = await login(company.admin.email);
    const audit = await api()
      .get("/api/v1/audit-logs?action=auth.refresh_token.reuse_detected")
      .set(auth(fresh.token)).expect(200);
    expect(audit.body.data).toHaveLength(1);
  });

  it("logout revokes the refresh token", async () => {
    const company = await createCompany();
    await api().post("/api/v1/auth/logout").set("Cookie", company.adminCookie).expect(200);
    const res = await api().post("/api/v1/auth/refresh").set("Cookie", company.adminCookie);
    expect(res.status).toBe(401);
  });
});

describe("password lifecycle", () => {
  it("change-password revokes older access tokens but keeps this device signed in", async () => {
    const company = await createCompany();
    const other = await login(company.admin.email);

    const res = await api()
      .post("/api/v1/auth/change-password")
      .set(auth(company.adminToken))
      .send({ currentPassword: DEFAULT_PASSWORD, newPassword: "NewPassw0rd" });
    expect(res.status).toBe(200);

    expect((await api().get("/api/v1/auth/me").set(auth(other.token))).status).toBe(401);
    expect((await api().get("/api/v1/auth/me").set(auth(res.body.data.accessToken))).status).toBe(200);
  });

  it("wrong current password is a 400, not a 401", async () => {
    const company = await createCompany();
    const res = await api()
      .post("/api/v1/auth/change-password")
      .set(auth(company.adminToken))
      .send({ currentPassword: "wrong", newPassword: "NewPassw0rd" });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("AUTH_WRONG_PASSWORD");
  });

  it("forgot/reset password works once and logs out existing sessions", async () => {
    const company = await createCompany();
    const email = company.admin.email;

    const forgot = await api().post("/api/v1/auth/forgot-password").send({ email });
    const unknown = await api().post("/api/v1/auth/forgot-password").send({ email: "ghost@example.com" });
    expect(forgot.status).toBe(200);
    expect(unknown.body.message).toBe(forgot.body.message);

    const token = lastResetToken(email);
    const reset = await api().post("/api/v1/auth/reset-password").send({ token, password: "Reset1234" });
    expect(reset.status).toBe(200);

    const again = await api().post("/api/v1/auth/reset-password").send({ token, password: "Reset5678" });
    expect(again.status).toBe(400);
    expect(again.body.error.code).toBe("AUTH_TOKEN_EXPIRED_OR_USED");

    expect((await api().get("/api/v1/auth/me").set(auth(company.adminToken))).status).toBe(401);
    await login(email, "Reset1234");
  });
});

describe("access tokens", () => {
  it("rejects missing, malformed and tampered tokens", async () => {
    const company = await createCompany();
    expect((await api().get("/api/v1/auth/me")).status).toBe(401);
    expect((await api().get("/api/v1/auth/me").set(auth("not-a-jwt"))).status).toBe(401);

    const [header, payload, signature] = company.adminToken.split(".");
    const tampered = `${header}.${payload}.${signature.slice(0, -2)}xx`;
    expect((await api().get("/api/v1/auth/me").set(auth(tampered))).status).toBe(401);
  });

  it("logout-all invalidates every token", async () => {
    const company = await createCompany();
    await api().post("/api/v1/auth/logout-all").set(auth(company.adminToken)).expect(200);
    expect((await api().get("/api/v1/auth/me").set(auth(company.adminToken))).status).toBe(401);
    expect((await api().post("/api/v1/auth/refresh").set("Cookie", company.adminCookie)).status).toBe(401);
  });
});

describe("HTTP basics", () => {
  it("returns a structured 404 for unknown routes", async () => {
    const res = await api().get("/api/v1/does-not-exist");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
    expect(res.body.requestId).toBeTruthy();
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await api().post("/api/v1/auth/login").set("Content-Type", "application/json").send("{bad json");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("echoes a request id and sets security headers", async () => {
    const res = await api().get("/api/health").set("X-Request-Id", "trace-123");
    expect(res.headers["x-request-id"]).toBe("trace-123");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-powered-by"]).toBeUndefined();
  });
});
