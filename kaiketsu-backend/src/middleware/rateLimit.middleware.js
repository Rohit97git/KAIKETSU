import { rateLimit } from "express-rate-limit";
import env from "../config/env.js";
import { AppError, ErrorCodes } from "../core/errors.js";

const handler = (req, res, next) =>
  next(new AppError(429, ErrorCodes.RATE_LIMITED, "Too many requests. Please try again later."));

const common = {
  windowMs: env.rateLimitWindowMs,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler,
};

// In-memory counters: fine for one server. With several instances, switch to a
// shared store (rate-limit-redis) so the limit applies across all of them.
export const globalLimiter = rateLimit({ ...common, limit: env.rateLimitMax });

// Login, password reset and invite acceptance are the brute-force targets.
export const authLimiter = rateLimit({ ...common, limit: env.authRateLimitMax });
