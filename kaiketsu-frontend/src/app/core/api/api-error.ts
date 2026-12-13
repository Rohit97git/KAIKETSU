import { HttpErrorResponse } from '@angular/common/http';
import { ApiErrorBody, ApiErrorDetail } from './api.models';

/** Codes the backend sends (kaiketsu-backend/src/core/errors.js) plus client-side ones. */
export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  INVALID_JSON: 'INVALID_JSON',
  INVALID_ID: 'INVALID_ID',
  PAYLOAD_TOO_LARGE: 'PAYLOAD_TOO_LARGE',
  AUTH_REQUIRED: 'AUTH_REQUIRED',
  AUTH_TOKEN_INVALID: 'AUTH_TOKEN_INVALID',
  AUTH_INVALID_CREDENTIALS: 'AUTH_INVALID_CREDENTIALS',
  AUTH_ACCOUNT_LOCKED: 'AUTH_ACCOUNT_LOCKED',
  AUTH_ACCOUNT_INACTIVE: 'AUTH_ACCOUNT_INACTIVE',
  AUTH_COMPANY_INACTIVE: 'AUTH_COMPANY_INACTIVE',
  AUTH_REFRESH_INVALID: 'AUTH_REFRESH_INVALID',
  AUTH_TOKEN_EXPIRED_OR_USED: 'AUTH_TOKEN_EXPIRED_OR_USED',
  AUTH_WRONG_PASSWORD: 'AUTH_WRONG_PASSWORD',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  ROUTE_NOT_FOUND: 'ROUTE_NOT_FOUND',
  CONFLICT: 'CONFLICT',
  DUPLICATE_KEY: 'DUPLICATE_KEY',
  CONCURRENT_MODIFICATION: 'CONCURRENT_MODIFICATION',
  RATE_LIMITED: 'RATE_LIMITED',
  BUSINESS_RULE_VIOLATION: 'BUSINESS_RULE_VIOLATION',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  // Client-side only
  NETWORK_ERROR: 'NETWORK_ERROR',
  UNKNOWN_ERROR: 'UNKNOWN_ERROR',
} as const;

export type ErrorCode = (typeof ErrorCodes)[keyof typeof ErrorCodes] | (string & {});

// Shown instead of the server's message where a friendlier, stable wording helps.
// Codes not listed here fall back to the server's message.
const FRIENDLY_MESSAGES: Partial<Record<string, string>> = {
  NETWORK_ERROR: 'Cannot reach the Kaiketsu server. Check your connection and try again.',
  INTERNAL_ERROR: 'Something went wrong on our side. Please try again.',
  UNKNOWN_ERROR: 'Something went wrong. Please try again.',
  RATE_LIMITED: 'Too many attempts. Please wait a few minutes and try again.',
  FORBIDDEN: 'You do not have permission to do that.',
  AUTH_REFRESH_INVALID: 'Your session has expired. Please sign in again.',
  AUTH_TOKEN_EXPIRED_OR_USED: 'This link is invalid or has expired. Ask for a new one.',
  PAYLOAD_TOO_LARGE: 'That is too much data to send at once.',
};

/** Every failed API call surfaces as an ApiError (see errorInterceptor). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
    readonly details: ApiErrorDetail[] = [],
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** The message to show a person. */
  get userMessage(): string {
    return FRIENDLY_MESSAGES[this.code] ?? this.message;
  }

  is(...codes: ErrorCode[]): boolean {
    return codes.includes(this.code);
  }

  static from(error: unknown): ApiError {
    if (error instanceof ApiError) return error;

    if (error instanceof HttpErrorResponse) {
      if (error.status === 0) {
        return new ApiError(0, ErrorCodes.NETWORK_ERROR, 'Network error');
      }
      const body = error.error as Partial<ApiErrorBody> | null;
      if (body && typeof body === 'object' && body.error?.code) {
        return new ApiError(
          error.status,
          body.error.code,
          body.message ?? error.statusText,
          body.error.details ?? [],
          body.requestId,
        );
      }
      // A proxy or gateway answered instead of the API.
      const code = error.status >= 500 ? ErrorCodes.INTERNAL_ERROR : ErrorCodes.UNKNOWN_ERROR;
      return new ApiError(error.status, code, error.statusText || 'Request failed');
    }

    return new ApiError(0, ErrorCodes.UNKNOWN_ERROR, error instanceof Error ? error.message : 'Unknown error');
  }
}
