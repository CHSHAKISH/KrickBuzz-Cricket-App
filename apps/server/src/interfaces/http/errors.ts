import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError, type ErrorKind } from '../../application/errors.js';
import { RateLimitError } from '../../application/rate-limiter.js';

const STATUS_BY_KIND: Record<ErrorKind, number> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rejected_content: 422,
  rate_limited: 429,
  unavailable: 503,
};

interface ErrorResponse {
  status: number;
  code: string;
  message: string;
}

/** Errors raised by Express itself, such as malformed JSON or an oversized body. */
function isClientHttpError(error: unknown): error is Error & { status: number } {
  return (
    error instanceof Error &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status >= 400 &&
    error.status < 500
  );
}

function describeError(error: unknown): ErrorResponse {
  if (error instanceof AppError) {
    return { status: STATUS_BY_KIND[error.kind], code: error.code, message: error.message };
  }
  if (isClientHttpError(error)) {
    return error.status === 413
      ? { status: 413, code: 'BODY_TOO_LARGE', message: 'The request body is too large.' }
      : { status: error.status, code: 'BAD_REQUEST', message: 'The request could not be read.' };
  }
  return {
    status: 500,
    code: 'INTERNAL_ERROR',
    message: 'Something went wrong. Please try again.',
  };
}

export const notFoundHandler: RequestHandler = () => {
  throw new AppError('not_found', 'ROUTE_NOT_FOUND', 'This endpoint does not exist.');
};

/** Every failure leaves the API in one shape; unexpected details go to the log only. */
export const errorHandler: ErrorRequestHandler = (error: unknown, req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const { status, code, message } = describeError(error);
  if (status >= 500) req.log.error({ err: error }, 'request failed');
  if (error instanceof RateLimitError) res.set('Retry-After', String(error.retryAfterSeconds));
  if (status === 401) res.set('WWW-Authenticate', 'Bearer');
  res.status(status).json({ error: { code, message, requestId: req.id } });
};
