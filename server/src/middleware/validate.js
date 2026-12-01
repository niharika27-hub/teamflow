import { validationResult } from 'express-validator';
import { AppError } from '../utils/AppError.js';

/** Runs after express-validator chains; turns failures into a 422 response. */
export const validate = (req, _res, next) => {
  const result = validationResult(req);
  if (result.isEmpty()) return next();
  const errors = result.array().map((e) => ({ field: e.path, message: e.msg }));
  return next(new AppError('Validation failed', 422, 'VALIDATION_ERROR', errors));
};

/** Reject query parameters that are not on the allow-list. */
export const allowQuery = (...allowed) => (req, _res, next) => {
  const extra = Object.keys(req.query).filter((k) => !allowed.includes(k));
  if (extra.length) return next(AppError.badRequest(`Unknown query parameter(s): ${extra.join(', ')}`, 'INVALID_QUERY'));
  return next();
};
