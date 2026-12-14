/**
 * Base class for all expected/handled errors. `message` is safe to
 * return to the client verbatim; anything that shouldn't be exposed
 * (stack traces, DB errors, third-party error bodies) must be logged
 * server-side and translated into one of these before it reaches a
 * route handler's response.
 */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode: number, code: string) {
    super(message);
    this.name = new.target.name;
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Invalid request') {
    super(message, 422, 'VALIDATION_ERROR');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Request could not be completed due to a conflict') {
    super(message, 409, 'CONFLICT');
  }
}

export class PaymentRequiredError extends AppError {
  constructor(message = 'Payment required to complete this document') {
    super(message, 402, 'PAYMENT_REQUIRED');
  }
}

export class UpstreamServiceError extends AppError {
  constructor(message = 'A dependent service is unavailable') {
    super(message, 502, 'UPSTREAM_ERROR');
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests. Please wait a moment and try again.') {
    super(message, 429, 'RATE_LIMITED');
  }
}

export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}
