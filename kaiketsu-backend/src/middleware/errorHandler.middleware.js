import mongoose from "mongoose";
import { AppError, ErrorCodes } from "../core/errors.js";
import { getLogger } from "../core/logger.js";

// Converts anything thrown into the standard error response:
// { success: false, message, error: { code, details? }, requestId }
const toAppError = (err) => {
  if (err instanceof AppError) return err;

  if (err.type === "entity.parse.failed") {
    return new AppError(400, ErrorCodes.INVALID_JSON, "Request body is not valid JSON");
  }
  if (err.type === "entity.too.large") {
    return new AppError(413, ErrorCodes.PAYLOAD_TOO_LARGE, "Request body is too large");
  }

  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) => ({ path: e.path, message: e.message }));
    return new AppError(400, ErrorCodes.VALIDATION_ERROR, "Validation failed", details);
  }
  if (err instanceof mongoose.Error.CastError) {
    return new AppError(400, ErrorCodes.INVALID_ID, `Invalid value for ${err.path}`);
  }
  if (err instanceof mongoose.Error.VersionError) {
    return new AppError(
      409,
      ErrorCodes.CONCURRENT_MODIFICATION,
      "This record was changed by someone else. Reload it and try again.",
    );
  }
  if (err.code === 11000) {
    const field = Object.keys(err.keyValue ?? err.keyPattern ?? {}).filter((key) => key !== "company")[0];
    return new AppError(
      409,
      ErrorCodes.DUPLICATE_KEY,
      field ? `A record with this ${field} already exists` : "A record with this value already exists",
      field ? [{ path: field }] : undefined,
    );
  }

  return null;
};

// Express recognises error handlers by their four arguments, so `next` must stay.
const errorHandler = (err, req, res, next) => {
  const appError = toAppError(err);
  const log = getLogger();

  if (!appError) {
    log.error({ err }, "Unhandled error");
  } else if (appError.statusCode >= 500) {
    log.error({ err }, appError.message);
  }

  const status = appError?.statusCode ?? 500;
  const body = {
    success: false,
    message: appError && status < 500 ? appError.message : "Internal server error",
    error: { code: appError && status < 500 ? appError.code : ErrorCodes.INTERNAL_ERROR },
    requestId: req.id,
  };
  if (appError?.details && status < 500) {
    body.error.details = appError.details;
  }

  res.status(status).json(body);
};

export const notFoundHandler = (req, res) => {
  res.status(400).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found`,
    error: { code: ErrorCodes.ROUTE_NOT_FOUND },
    requestId: req.id,
  });
};

export default errorHandler;
