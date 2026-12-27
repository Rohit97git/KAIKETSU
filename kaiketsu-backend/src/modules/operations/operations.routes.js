import express from "express";
import { z } from "zod";
import authenticate from "../../middleware/authenticate.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { sendCreated, sendSuccess } from "../../core/response.js";
import { objectId } from "../../core/validators.js";
import * as v from "./validation.js";
import * as ops from "./operations.service.js";
import { publishAfterWrite } from "../../core/live.js";
import { report } from "./reports.js";

const router = express.Router();
router.use(authenticate, publishAfterWrite);
function handle(fn, response = sendSuccess) {
  return async (req, res) => response(res, { data: await fn(req.auth, req.valid ?? {}, req.body) });
}
router.get("/config", handle(ops.configuration));
router.get("/reports", handle(report));
router.put(
  "/config",
  validate({ body: v.settings }),
  handle((a, r) => ops.configure(a, r.body)),
);
router.get("/inbox", handle(ops.inbox));
router.patch(
  "/inbox",
  validate({ body: z.strictObject({ id: objectId.optional() }) }),
  handle(async (a, r) => {
    await ops.read(a, r.body.id);
    return ops.inbox(a);
  }),
);
router.get(
  "/records/:kind",
  validate({ ...v.mod, query: v.listQuery }),
  handle((a, r) => ops.list(a, r.params.kind, r.query)),
);
router.post(
  "/records/:kind",
  validate({ ...v.mod, body: v.rowBody }),
  handle((a, r) => ops.save(a, r.params.kind, r.body), sendCreated),
);
router.get(
  "/records/:kind/:id",
  validate(v.refs),
  handle((a, r) => ops.detail(a, r.params.kind, r.params.id)),
);
router.put(
  "/records/:kind/:id",
  validate({ ...v.refs, body: v.editBody }),
  handle((a, r) => ops.save(a, r.params.kind, r.body, r.params.id)),
);
router.post(
  "/records/:kind/:id/actions",
  validate({ ...v.refs, body: v.actionBody }),
  handle((a, r) => ops.act(a, r.params.kind, r.params.id, r.body)),
);
router.put(
  "/records/:kind/:id/file",
  validate({
    ...v.refs,
    query: z.strictObject({
      version: z.coerce.number().int().min(0),
      name: z.string().regex(/^[a-zA-Z0-9 _.-]{1,100}\.(pdf|txt|png|jpg|jpeg|csv)$/i),
    }),
  }),
  express.raw({ type: "application/octet-stream", limit: "2mb" }),
  handle((a, r, b) => ops.attach(a, r.params.kind, r.params.id, r.query, b)),
);
router.get("/records/:kind/:id/file", validate(v.refs), async (req, res) => {
  const file = await ops.download(req.auth, req.valid.params.kind, req.valid.params.id);
  res
    .set("Cache-Control", "private, no-store")
    .attachment(file.name)
    .type("application/octet-stream")
    .send(file.content);
});
export default router;
