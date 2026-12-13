import dotenv from "dotenv";
import { z } from "zod";

dotenv.config({ quiet: true });

// Accept the short forms people tend to write in .env files.
const NODE_ENV_ALIASES = { dev: "development", prod: "production" };

const envSchema = z.object({
  NODE_ENV: z
    .string()
    .default("development")
    .transform((value) => NODE_ENV_ALIASES[value.toLowerCase()] ?? value.toLowerCase())
    .pipe(z.enum(["development", "test", "production"])),
  PORT: z.coerce.number().int().positive().default(5000),
  MONGO_URI: z.string().min(1, "MONGO_URI must be set in the .env file"),

  JWT_SECRET: z
    .string({ error: "JWT_SECRET must be set in the .env file" })
    .min(32, "JWT_SECRET must be at least 32 characters long"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),

  BCRYPT_ROUNDS: z.coerce.number().int().min(4).max(15).default(12),
  LOGIN_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  LOGIN_LOCK_MINUTES: z.coerce.number().int().positive().default(15),
  INVITE_TTL_HOURS: z.coerce.number().int().positive().default(72),
  PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().positive().default(30),

  CORS_ORIGINS: z.string().default("http://localhost:4200"),
  FRONTEND_URL: z.string().url().default("http://localhost:4200"),
  // Number of reverse proxies in front of the app (0 = direct). Needed for correct client IPs.
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),

  RATE_LIMIT_WINDOW_MINUTES: z.coerce.number().int().positive().default(15),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(300),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .optional(),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  const problems = parsed.error.issues
    .map((issue) => `  - ${issue.path.join(".")}: ${issue.message}`)
    .join("\n");
  throw new Error(`Invalid environment configuration:\n${problems}`);
}

const raw = parsed.data;

const env = Object.freeze({
  nodeEnv: raw.NODE_ENV,
  isProduction: raw.NODE_ENV === "production",
  isTest: raw.NODE_ENV === "test",
  port: raw.PORT,
  mongoUri: raw.MONGO_URI,

  jwtSecret: raw.JWT_SECRET,
  jwtAccessExpiresIn: raw.JWT_ACCESS_EXPIRES_IN,
  refreshTokenTtlDays: raw.REFRESH_TOKEN_TTL_DAYS,

  bcryptRounds: raw.BCRYPT_ROUNDS,
  loginMaxAttempts: raw.LOGIN_MAX_ATTEMPTS,
  loginLockMinutes: raw.LOGIN_LOCK_MINUTES,
  inviteTtlHours: raw.INVITE_TTL_HOURS,
  passwordResetTtlMinutes: raw.PASSWORD_RESET_TTL_MINUTES,

  corsOrigins: raw.CORS_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean),
  frontendUrl: raw.FRONTEND_URL.replace(/\/$/, ""),
  trustProxy: raw.TRUST_PROXY,

  rateLimitWindowMs: raw.RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
  rateLimitMax: raw.RATE_LIMIT_MAX,
  authRateLimitMax: raw.AUTH_RATE_LIMIT_MAX,

  logLevel:
    raw.LOG_LEVEL ??
    (raw.NODE_ENV === "test" ? "silent" : raw.NODE_ENV === "production" ? "info" : "debug"),
});

export default env;
