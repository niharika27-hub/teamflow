import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { metrics, recordError } from '../services/metricsService.js';
import { captureException } from '../services/monitoring.js';

export const notFoundHandler = (req, _res, next) =>
  next(AppError.notFound(`Route not found: ${req.method} ${req.originalUrl.split('?')[0]}`, 'ROUTE_NOT_FOUND'));

// Converts known library errors into AppError so every response has the same shape.
function normalise(err) {
  if (err instanceof AppError) return err;
  if (err.name === 'ValidationError' && err.errors) {
    const list = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
    return new AppError('Validation failed', 422, 'VALIDATION_ERROR', list);
  }
  if (err.name === 'CastError') return AppError.badRequest(`Invalid ${err.path}`, 'INVALID_ID');
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern || {})[0] || 'field';
    return AppError.conflict(`A record with this ${field} already exists`, 'DUPLICATE');
  }
  if (err.name === 'MulterError') {
    return AppError.badRequest(err.code === 'LIMIT_FILE_SIZE' ? 'File is too large' : err.message, 'UPLOAD_ERROR');
  }
  if (err.type === 'entity.parse.failed') return AppError.badRequest('Malformed JSON body', 'BAD_JSON');
  if (err.type === 'entity.too.large') return new AppError('Request body too large', 413, 'PAYLOAD_TOO_LARGE');
  return null;
}

 
export const errorHandler = (err, req, res, _next) => {
  const known = normalise(err);
  if (!known) {
    logger.error({ err, path: req.path, id: req.id }, 'Unhandled error');
    metrics.errors += 1;
    recordError({ message: err.message, path: req.path });
    captureException(err, { path: req.path, requestId: req.id });
    return res.status(500).json({
      success: false,
      // Never expose internals in production.
      message: env.isProd ? 'Something went wrong' : err.message,
      errors: [],
      code: 'INTERNAL_ERROR',
    });
  }
  if (known.statusCode >= 500) metrics.errors += 1;
  return res.status(known.statusCode).json({ success: false, message: known.message, errors: known.errors, code: known.code });
};
