import express from "express";
import { z } from "zod";
import { sendCreated, sendSuccess } from "../../core/response.js";
import { idParams, optionalText } from "../../core/validators.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { requirePermission } from "../../middleware/authorize.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import { isValidGrant } from "./permissions.js";
import rbacService from "./rbac.service.js";

const grant = z.string().refine(isValidGrant, "Unknown permission or scope");

const createRoleSchema = {
  body: z.object({
    key: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Key must be 2-40 characters: letters, digits, underscore"),
    name: z.string().trim().min(2).max(60),
    description: optionalText(250),
    permissions: z.array(grant).max(200),
  }),
};

const updateRoleSchema = {
  params: idParams,
  body: z.object({
    version: z.number().int().min(0),
    name: z.string().trim().min(2).max(60).optional(),
    description: optionalText(250),
    permissions: z.array(grant).max(200).optional(),
  }),
};

const router = express.Router();

router.get("/permissions", authenticate, requirePermission("roles.read"), (req, res) =>
  sendSuccess(res, { data: rbacService.listPermissions() }),
);

router.get("/roles", authenticate, requirePermission("roles.read"), async (req, res) =>
  sendSuccess(res, { data: await rbacService.listRoles() }),
);

router.get("/roles/:id", authenticate, requirePermission("roles.read"), validate({ params: idParams }), async (req, res) =>
  sendSuccess(res, { data: await rbacService.getRole(req.valid.params.id) }),
);

router.post("/roles", authenticate, requirePermission("roles.manage"), validate(createRoleSchema), async (req, res) =>
  sendCreated(res, { message: "Role created", data: await rbacService.createRole(req.auth, req.valid.body) }),
);

router.patch("/roles/:id", authenticate, requirePermission("roles.manage"), validate(updateRoleSchema), async (req, res) =>
  sendSuccess(res, {
    message: "Role updated",
    data: await rbacService.updateRole(req.auth, req.valid.params.id, req.valid.body),
  }),
);

router.delete("/roles/:id", authenticate, requirePermission("roles.manage"), validate({ params: idParams }), async (req, res) => {
  await rbacService.deleteRole(req.auth, req.valid.params.id);
  sendSuccess(res, { message: "Role deleted" });
});

export default router;
