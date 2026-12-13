import request from "supertest";
import app from "../src/app.js";
import { outbox } from "../src/core/mailer.js";

export const api = () => request(app);

export const DEFAULT_PASSWORD = "Passw0rd!";

let counter = 0;
const unique = () => `${Date.now().toString(36)}${(counter += 1)}`;

export const auth = (token) => ({ Authorization: `Bearer ${token}` });

export const refreshCookieFrom = (res) =>
  (res.headers["set-cookie"] ?? []).find((cookie) => cookie.startsWith("kaiketsu_rt="))?.split(";")[0];

export const login = async (email, password = DEFAULT_PASSWORD) => {
  const res = await api().post("/api/v1/auth/login").send({ email, password });
  if (res.status !== 200) throw new Error(`Login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.accessToken, cookie: refreshCookieFrom(res), user: res.body.data.user };
};

// Registers a company and logs its administrator in.
export const createCompany = async () => {
  const id = unique();
  const email = `admin-${id}@example.com`;
  const res = await api()
    .post("/api/v1/auth/register")
    .send({
      companyName: `Company ${id}`,
      companyCode: `C${id}`.slice(0, 20).toUpperCase(),
      firstName: "Ada",
      lastName: "Admin",
      email,
      password: DEFAULT_PASSWORD,
    });
  if (res.status !== 201) throw new Error(`Register failed: ${res.status} ${JSON.stringify(res.body)}`);

  const session = await login(email);
  const roles = await api().get("/api/v1/roles").set(auth(session.token));
  const roleIds = Object.fromEntries(roles.body.data.map((role) => [role.key, role.id]));

  return { company: res.body.data.company, admin: session.user, adminToken: session.token, adminCookie: session.cookie, roleIds };
};

const lastTokenSentTo = (email, path) => {
  const message = [...outbox].reverse().find((m) => m.to === email && m.text.includes(path));
  return message?.text.match(/token=([\w-]+)/)?.[1];
};

export const lastInviteToken = (email) => lastTokenSentTo(email, "/accept-invite");
export const lastResetToken = (email) => lastTokenSentTo(email, "/reset-password");

// Invites a user with the given role keys, accepts the invitation and logs in.
export const createUser = async (company, { roles = ["EMPLOYEE"], managerId, inviterToken } = {}) => {
  const email = `user-${unique()}@example.com`;
  const res = await api()
    .post("/api/v1/users/invite")
    .set(auth(inviterToken ?? company.adminToken))
    .send({
      firstName: "Test",
      lastName: "User",
      email,
      roleIds: roles.map((key) => company.roleIds[key]),
      ...(managerId && { managerId }),
    });
  if (res.status !== 201) throw new Error(`Invite failed: ${res.status} ${JSON.stringify(res.body)}`);

  const accept = await api()
    .post("/api/v1/auth/accept-invite")
    .send({ token: lastInviteToken(email), password: DEFAULT_PASSWORD });
  if (accept.status !== 200) throw new Error(`Accept failed: ${accept.status} ${JSON.stringify(accept.body)}`);

  const session = await login(email);
  return { ...session, id: session.user.id, email };
};
