import express from "express";
import { z } from "zod";
import { paginationQuery } from "../../core/pagination.js";
import { sendSuccess } from "../../core/response.js";
import { objectId } from "../../core/validators.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { requirePermission } from "../../middleware/authorize.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import auditService from "./audit.service.js";

const listAuditSchema = {
  query: z.object({
    ...paginationQuery,
    action: z.string().trim().max(100).optional(), // prefix match: "user." matches all user actions
    entityType: z.string().trim().max(50).optional(),
    entityId: objectId.optional(),
    actor: objectId.optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
  }),
};

const router = express.Router();
router.use(authenticate);

router.get("/", requirePermission("audit.read"), validate(listAuditSchema), async (req, res) => {
  const { items, meta } = await auditService.list(req.valid.query);
  sendSuccess(res, { data: items, meta });
});

export default router;
