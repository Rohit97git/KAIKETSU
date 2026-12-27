import express from "express";
import { z } from "zod";
import { idParams, objectId } from "../../core/validators.js";
import { sendSuccess, sendCreated } from "../../core/response.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import * as work from "./work.service.js";

const router = express.Router();
router.use(authenticate);
const day = z.iso.date();
const version = z.int().nonnegative();
const text = z.string().trim().min(2).max(120);
router.get("/", validate({ query: z.object({ team: z.enum(["true", "false"]).default("false") }) }), async (req, res) =>
  sendSuccess(res, { data: await work.overview(req.auth, { team: req.valid.query.team === "true" }) }),
);
router.post(
  "/attendance",
  validate({ body: z.strictObject({ action: z.enum(["in", "out", "break", "resume"]) }) }),
  async (req, res) => sendSuccess(res, { data: await work.clock(req.auth, req.valid.body.action) }),
);
router.post("/holidays", validate({ body: z.strictObject({ name: text, date: day }) }), async (req, res) =>
  sendCreated(res, { data: await work.holiday(req.auth, req.valid.body) }),
);
router.delete(
  "/holidays/:id",
  validate({ params: idParams, query: z.strictObject({ version: z.coerce.number().int().min(0) }) }),
  async (req, res) => sendSuccess(res, { data: await work.holiday(req.auth, req.valid.query, req.valid.params.id) }),
);
router.post(
  "/leave",
  validate({ body: z.strictObject({ from: day, to: day, category: z.enum(["Annual", "Sick", "Personal"]) }) }),
  async (req, res) => sendCreated(res, { data: await work.requestLeave(req.auth, req.valid.body) }),
);
router.patch(
  "/leave/:id",
  validate({
    params: idParams,
    body: z.strictObject({ version, status: z.enum(["Approved", "Rejected", "Cancelled"]) }),
  }),
  async (req, res) => sendSuccess(res, { data: await work.decideLeave(req.auth, req.valid.params.id, req.valid.body) }),
);
router.post(
  "/tasks",
  validate({
    body: z.strictObject({
      title: text,
      checklist: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
      due: day,
      priority: z.enum(["High", "Normal", "Low"]),
      owner: objectId.optional(),
    }),
  }),
  async (req, res) => sendCreated(res, { data: await work.createTask(req.auth, req.valid.body) }),
);
router.patch(
  "/tasks/:id",
  validate({
    params: idParams,
    body: z.union([
      z.strictObject({ version, status: z.enum(["To do", "In progress", "Done"]) }),
      z.strictObject({ version, item: objectId, done: z.boolean() }),
    ]),
  }),
  async (req, res) => sendSuccess(res, { data: await work.changeTask(req.auth, req.valid.params.id, req.valid.body) }),
);
export default router;
