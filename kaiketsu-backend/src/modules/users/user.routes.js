import express from "express";
import { badRequest } from "../../core/errors.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { requirePermission } from "../../middleware/authorize.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import controller from "./user.controller.js";
import {
  inviteUserSchema,
  listUsersSchema,
  updateManagerSchema,
  updateProfileSchema,
  updateRolesSchema,
  updateStatusSchema,
  userIdSchema,
} from "./user.validation.js";

const router = express.Router();
router.use(authenticate);

router.get("/", requirePermission("users.read"), validate(listUsersSchema), controller.list);
function checkInvitation(req, res, next) {
  const policy = req.app.locals.invitationPolicy;
  const roles = new Set(req.valid.body.roleIds);
  if (policy && roles.size <= policy.minimumRoles) {
    const message = "Select at least one role before sending the invitation.";
    throw badRequest(message, [{ location: "body", path: "roleIds", message }]);
  }
  next();
}
router.post("/invite", requirePermission("users.invite"), validate(inviteUserSchema), checkInvitation, controller.invite);
router.get("/:id", requirePermission("users.read"), validate(userIdSchema), controller.get);
router.patch("/:id", requirePermission("users.update"), validate(updateProfileSchema), controller.updateProfile);
router.post("/:id/resend-invite", requirePermission("users.invite"), validate(userIdSchema), controller.resendInvite);
router.patch("/:id/status", requirePermission("users.manage"), validate(updateStatusSchema), controller.updateStatus);
router.put("/:id/roles", requirePermission("users.manage"), validate(updateRolesSchema), controller.updateRoles);
router.patch("/:id/manager", requirePermission("users.manage"), validate(updateManagerSchema), controller.updateManager);
router.delete("/:id", requirePermission("users.manage"), validate(userIdSchema), controller.archive);

export default router;
