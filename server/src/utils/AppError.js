// Custom operational error carrying an HTTP status and a machine-readable code.
export class AppError extends Error {
  constructor(message, statusCode = 500, code = 'INTERNAL_ERROR', errors = []) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }

  static badRequest(m = 'Bad request', code = 'BAD_REQUEST', errors) { return new AppError(m, 400, code, errors); }
  static unauthorized(m = 'Authentication required', code = 'UNAUTHORIZED') { return new AppError(m, 401, code); }
  static forbidden(m = 'You do not have permission', code = 'FORBIDDEN') { return new AppError(m, 403, code); }
  static notFound(m = 'Resource not found', code = 'NOT_FOUND') { return new AppError(m, 404, code); }
  static conflict(m = 'Conflict', code = 'CONFLICT') { return new AppError(m, 409, code); }
  static tooMany(m = 'Limit reached', code = 'LIMIT_REACHED') { return new AppError(m, 429, code); }
}
