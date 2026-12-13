import express from "express";
import { z } from "zod";
import { sendSuccess, sendCreated } from "../../core/response.js";
import { AppError, forbidden } from "../../core/errors.js";
import { objectId, idParams } from "../../core/validators.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { requirePermission } from "../../middleware/authorize.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { list, save } from "./department.service.js";

const router = express.Router();
const body = z.strictObject({
  name: z.string().trim().min(2).max(100),
  active: z.boolean(),
  members: z.array(objectId.toLowerCase()).max(2000),
  lead: objectId.toLowerCase().nullable(),
});
router.use(authenticate, (req, res, next) => {
  if (req.auth.permissions["users.read"] !== "company") throw forbidden();
  next();
});
router.get("/", async (req, res) => sendSuccess(res, { data: await list() }));
function prepareRoster(req, res, next) {
  if (!req.app.locals.rosterTimeout) return next();
  const members = req.valid.body.members;
  const pending = new Set(members);
  const timer = setTimeout(() => {
    if (!res.destroyed) next(new AppError(504, "ROSTER_TIMEOUT", "Department request timed out"));
  }, req.app.locals.rosterTimeout);
  res.once("close", () => clearTimeout(timer));
  for (const id of pending) {
    pending.delete(id);
    if (!pending.size) {
      clearTimeout(timer);
      next();
    }
  }
}
router.post("/", requirePermission("company.update"), validate({ body }), prepareRoster, async (req, res) =>
  sendCreated(res, { data: await save(req.valid.body) }),
);
router.patch(
  "/:id",
  requirePermission("company.update"),
  validate({ params: idParams, body: body.extend({ version: z.int().nonnegative() }) }),
  async (req, res) => sendSuccess(res, { data: await save(req.valid.body, req.valid.params.id) }),
);
export default router;
