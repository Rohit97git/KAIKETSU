import express from "express";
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
router.post("/logout-all", authenticate, controller.logoutAll);
router.post("/change-password", authenticate, authLimiter, validate(changePasswordSchema), controller.changePassword);
router.get("/login-history", authenticate, validate(loginHistorySchema), controller.loginHistory);

export default router;
