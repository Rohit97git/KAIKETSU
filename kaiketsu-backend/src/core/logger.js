import pino from "pino";
import env from "../config/env.js";
import { getContext } from "./context.js";

const logger = pino({
  level: env.logLevel,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      'res.headers["set-cookie"]',
      "*.password",
      "*.currentPassword",
      "*.newPassword",
      "*.token",
      "*.refreshToken",
    ],
    censor: "[REDACTED]",
  },
  ...(env.nodeEnv === "development" && {
    transport: { target: "pino-pretty", options: { translateTime: "SYS:HH:MM:ss", ignore: "pid,hostname" } },
  }),
});

// The request-scoped logger (carries requestId) when inside a request, else the root logger.
export const getLogger = () => getContext()?.log ?? logger;

export default logger;
