import { it } from "vitest";
import { api, auth, createCompany, createUser } from "./helpers.js";
const path = "/api/v1/departments";
const data = { name: "Design", active: true, members: [], lead: null };
it("isolates departments and checks company-wide directory access", async () => {
  const a = await createCompany(),
    b = await createCompany(),
    employee = await createUser(a);
  const {
    body: { data: d },
  } = await api().post(path).set(auth(a.adminToken)).send(data).expect(201);
  await api().get(path).set(auth(employee.token)).expect(403);
  await api().get(path).set(auth(b.adminToken)).expect(200, { success: true, data: [] });
  await api()
    .patch(path + "/" + d.id)
    .set(auth(b.adminToken))
    .send({ ...data, version: 0 })
    .expect(404);
  await api()
    .post(path)
    .set(auth(b.adminToken))
    .send({ ...data, members: [employee.id] })
    .expect(400);
  await api().post(path).set(auth(b.adminToken)).send(data).expect(201);
  const hr = await createUser(a, { roles: ["HR"] });
  await api().get(path).set(auth(hr.token)).expect(200);
  await api().post(path).set(auth(hr.token)).send(data).expect(403);
});
it("checks membership, duplicates, lead and stale edits", async () => {
  const a = await createCompany(),
    person = await createUser(a),
    headers = auth(a.adminToken);
  const post = (body) => api().post(path).set(headers).send(body);
  await post({ ...data, lead: person.id }).expect(400);
  const team = { ...data, members: [person.id], lead: person.id };
  const {
    body: { data: d },
  } = await post(team).expect(201);
  await post({ ...data, name: "design" }).expect(409);
  await post({ ...team, name: "Sales" }).expect(409);
  const patch = () =>
    api()
      .patch(path + "/" + d.id)
      .set(headers)
      .send({ ...data, active: false, version: d.version });
  await patch().expect(200);
  await patch().expect(409);
  await post({ ...team, name: "Sales" }).expect(201);
});
