import { expect, it } from "vitest";
import { api, auth, createCompany, createUser, login } from "./helpers.js";
const base = "/api/v1/operations";
it("requires resuming a break before clocking out", async () => {
  const a = await createCompany();
  const clock = (action) => api().post("/api/v1/work/attendance").set(auth(a.adminToken)).send({ action });
  await clock("in").expect(200);
  await clock("break").expect(200);
  await clock("break").expect(409);
  await clock("out").expect(409);
  const result = await api().get("/api/v1/work").set(auth(a.adminToken)).expect(200);
  expect(result.body.data.clock).toBe("On break");
  await clock("resume").expect(200);
  await clock("out").expect(200);
});
const client = (token) => (method, path) => {
  const request = api();
  return request[method](base + path).set(auth(token));
};
it("keeps projects, attachments and unpublished documents in scope", async () => {
  const a = await createCompany(),
    b = await createCompany(),
    employee = await createUser(a);
  const admin = client(a.adminToken),
    other = client(b.adminToken),
    person = client(employee.token);
  const body = { title: "Release", values: { start: "2027-01-01", end: "2027-01-05", priority: "Normal" } };
  const project = await admin("post", "/records/projects").send(body).expect(201);
  const path = "/records/projects/" + project.body.data.id;
  await other("get", path).expect(404);
  await admin("put", path + "/file?name=brief.txt&version=0")
    .type("application/octet-stream")
    .send(Buffer.from("Brief"))
    .expect(200);
  await other("get", path + "/file").expect(404);
  await admin("put", path)
    .send({ ...body, version: 0 })
    .expect(409);
  await admin("post", "/records/documents").send({ title: "Internal document", values: {} }).expect(201);
  const hidden = await person("get", "/records/documents?state=Draft").expect(200);
  expect(hidden.body.data.total).toBe(0);
  await person("get", "/records/employees").expect(403);
  const report = await person("get", "/reports").expect(200);
  expect(report.body.data.map((g) => g.kind)).toEqual(["projects"]);
});
it("enforces approval order, version checks and unique reviewers", async () => {
  const a = await createCompany(),
    employee = await createUser(a),
    hr = await createUser(a, { roles: ["HR"] }),
    finance = await createUser(a, { roles: ["FINANCE"] });
  const admin = client(a.adminToken),
    person = client(employee.token);
  const config = (await admin("get", "/config")).body.data.preferences;
  const rules = [{ kind: "expenses", roles: ["HR"], threshold: 100, extra: "FINANCE" }];
  await admin("put", "/config")
    .send({ ...config, rules })
    .expect(200);
  await person("put", "/config")
    .send({ ...config, rules })
    .expect(403);
  await admin("put", "/config")
    .send({ ...config, rules })
    .expect(409);
  const claim = await person("post", "/records/expenses")
    .send({ title: "Rail fare", values: { amount: "100.05", category: "Travel", day: "2027-01-01" } })
    .expect(201);
  expect(claim.body.data.totalMinor).toBe(10005);
  const act = (token, version, action = "Approve") =>
    client(token)("post", "/records/expenses/" + claim.body.data.id + "/actions").send({ version, action });
  await act(employee.token, 0, "Submit").expect(200);
  await act(employee.token, 1).expect(403);
  await act(finance.token, 1).expect(403);
  await act(hr.token, 1).expect(200);
  await act(finance.token, 1).expect(409);
  const final = await act(finance.token, 2).expect(200);
  expect(final.body.data.state).toBe("Approved");
  expect((await person("get", "/inbox")).body.data.unread).toBeGreaterThan(0);
});
it("revokes one device without affecting the other", async () => {
  const a = await createCompany(),
    second = await login(a.admin.email);
  const sessions = (await api().get("/api/v1/auth/sessions").set(auth(a.adminToken)).expect(200)).body.data;
  expect(sessions).toHaveLength(2);
  const id = sessions.find((s) => !s.current).id;
  await api()
    .delete("/api/v1/auth/sessions/" + id)
    .set(auth(a.adminToken))
    .expect(200);
  await api().get("/api/v1/auth/me").set(auth(second.token)).expect(401);
  await api().get("/api/v1/auth/me").set(auth(a.adminToken)).expect(200);
});
