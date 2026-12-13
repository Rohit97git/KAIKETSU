// Machine-readable error codes. The Angular app maps these to user-facing
// messages, so treat them as part of the public API: add new ones, never rename.
export const ErrorCodes = Object.freeze({
  VALIDATION_ERROR: "VALIDATION_ERROR",
  INVALID_JSON: "INVALID_JSON",
  INVALID_ID: "INVALID_ID",
  PAYLOAD_TOO_LARGE: "PAYLOAD_TOO_LARGE",

  AUTH_REQUIRED: "AUTH_REQUIRED",
  AUTH_TOKEN_INVALID: "AUTH_TOKEN_INVALID",
  AUTH_INVALID_CREDENTIALS: "AUTH_INVALID_CREDENTIALS",
  AUTH_ACCOUNT_LOCKED: "AUTH_ACCOUNT_LOCKED",
  AUTH_ACCOUNT_INACTIVE: "AUTH_ACCOUNT_INACTIVE",
  AUTH_COMPANY_INACTIVE: "AUTH_COMPANY_INACTIVE",
  AUTH_REFRESH_INVALID: "AUTH_REFRESH_INVALID",
  AUTH_TOKEN_EXPIRED_OR_USED: "AUTH_TOKEN_EXPIRED_OR_USED",
  AUTH_WRONG_PASSWORD: "AUTH_WRONG_PASSWORD",

  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  ROUTE_NOT_FOUND: "ROUTE_NOT_FOUND",
  CONFLICT: "CONFLICT",
  DUPLICATE_KEY: "DUPLICATE_KEY",
  CONCURRENT_MODIFICATION: "CONCURRENT_MODIFICATION",
  RATE_LIMITED: "RATE_LIMITED",
  BUSINESS_RULE_VIOLATION: "BUSINESS_RULE_VIOLATION",

  TENANT_CONTEXT_MISSING: "TENANT_CONTEXT_MISSING",
  INTERNAL_ERROR: "INTERNAL_ERROR",
});

export class AppError extends Error {
  constructor(statusCode, code, message, details) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export const badRequest = (message, details, code = ErrorCodes.VALIDATION_ERROR) =>
  new AppError(400, code, message, details);

export const unauthorized = (message = "Authentication required", code = ErrorCodes.AUTH_REQUIRED) =>
  new AppError(401, code, message);

export const forbidden = (
  message = "You do not have permission to perform this action",
  code = ErrorCodes.FORBIDDEN,
) => new AppError(403, code, message);

export const notFound = (message = "Resource not found") =>
  new AppError(404, ErrorCodes.NOT_FOUND, message);

export const conflict = (message, code = ErrorCodes.CONFLICT) =>
  new AppError(409, code, message);

export const businessRule = (message) =>
  new AppError(422, ErrorCodes.BUSINESS_RULE_VIOLATION, message);
