import express from "express";
import { z } from "zod";
import { RefreshToken } from "./auth.models.js";
import { badRequest, notFound } from "../../core/errors.js";
import { sendSuccess } from "../../core/response.js";
import audit from "../audit/audit.service.js";
import authenticate from "../../middleware/authenticate.middleware.js";
import { authLimiter } from "../../middleware/rateLimit.middleware.js";
import { validate } from "../../middleware/validate.middleware.js";
import controller from "./auth.controller.js";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginHistorySchema,
  loginSchema,
  registerSchema,
  tokenWithPasswordSchema,
} from "./auth.validation.js";

const router = express.Router();

// Public
router.post("/register", authLimiter, validate(registerSchema), controller.register);
router.post("/login", authLimiter, validate(loginSchema), controller.login);
router.post("/refresh", controller.refresh);
router.post("/logout", controller.logout);
router.post("/forgot-password", authLimiter, validate(forgotPasswordSchema), controller.forgotPassword);
router.post("/reset-password", authLimiter, validate(tokenWithPasswordSchema), controller.resetPassword);
router.post("/accept-invite", authLimiter, validate(tokenWithPasswordSchema), controller.acceptInvite);

// Signed in
router.get("/me", authenticate, controller.me);
router.get("/sessions", authenticate, async (req, res) => {
  const { user, company, family } = req.auth;
  const sessions = await RefreshToken.find({
    user: user._id,
    company: company._id,
    tokenVersion: user.tokenVersion,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .select("family userAgent createdByIp createdAt expiresAt")
    .sort({ createdAt: -1 })
    .lean();
  sendSuccess(res, {
    data: sessions.map((s) => ({
      id: s.family,
      current: s.family === family,
      device: s.userAgent,
      ip: s.createdByIp,
      lastRefresh: s.createdAt,
      expires: s.expiresAt,
    })),
  });
});
router.delete("/sessions/:id", authenticate, validate({ params: z.object({ id: z.uuid() }) }), async (req, res) => {
  const { user, company, family } = req.auth;
  if (req.valid.params.id === family) throw badRequest("Use Sign out for your current session.");
  const result = await RefreshToken.updateMany(
    { user: user._id, company: company._id, family: req.valid.params.id, revokedAt: null },
    { revokedAt: new Date(), revokedReason: "device_removed" },
  );
  if (!result.modifiedCount) throw notFound("Session no longer active.");
  await audit.record({ action: "auth.device.revoked", entityType: "User", entityId: user._id });
  sendSuccess(res, { message: "Device signed out" });
});
router.post("/logout-all", authenticate, controller.logoutAll);
router.post("/change-password", authenticate, authLimiter, validate(changePasswordSchema), controller.changePassword);
router.get("/login-history", authenticate, validate(loginHistorySchema), controller.loginHistory);

export default router;
