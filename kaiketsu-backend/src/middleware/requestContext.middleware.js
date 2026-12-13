import { randomUUID } from "node:crypto";
import { pinoHttp } from "pino-http";
import logger from "../core/logger.js";
import { runWithContext } from "../core/context.js";

const SAFE_REQUEST_ID = /^[\w-]{1,64}$/;

// Logs every request with a request id. A caller (gateway, Angular) may send its own
// X-Request-Id to correlate logs across systems; anything unsafe is replaced.
export const httpLogger = pinoHttp({
  logger,
  genReqId: (req) => {
    const incoming = req.headers["x-request-id"];
    return typeof incoming === "string" && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  },
  customLogLevel: (req, res, err) => {
    if (err || res.statusCode >= 500) return "error";
    if (res.statusCode >= 400) return "warn";
    return "info";
  },
  serializers: {
    req: (req) => ({ id: req.id, method: req.method, url: req.url }),
    res: (res) => ({ statusCode: res.statusCode }),
  },
});

// Opens the per-request context that services, Mongoose hooks and the audit log read.
export const requestContext = (req, res, next) => {
  res.setHeader("X-Request-Id", req.id);
  runWithContext(
    {
      requestId: req.id,
      ip: req.ip,
      userAgent: req.get("user-agent"),
      log: req.log,
      companyId: undefined,
      userId: undefined,
    },
    next,
  );
};
