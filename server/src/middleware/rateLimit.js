import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const make = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    // In tests we use a very high ceiling so suites do not interfere with each other.
    limit: env.isTest ? 10000 : max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { success: false, message, errors: [], code: 'RATE_LIMITED' },
  });

// Strict in production; relaxed in development so repeated manual / e2e testing does not lock you out.
// Override with AUTH_RATE_LIMIT_MAX (attempts per 15 minutes) and SENSITIVE_RATE_LIMIT_MAX (per hour).
const prodOr = (dev, prod) => (env.isProd ? prod : dev);
export const authLimiter = make(15 * 60 * 1000, Number(process.env.AUTH_RATE_LIMIT_MAX) || prodOr(300, 20), 'Too many attempts, please try again in a few minutes');
export const sensitiveLimiter = make(60 * 60 * 1000, Number(process.env.SENSITIVE_RATE_LIMIT_MAX) || prodOr(100, 10), 'Too many requests, please try again later');
// Per-IP ceiling across the API (per minute). Raise GLOBAL_RATE_LIMIT_MAX only for controlled load tests.
export const globalLimiter = make(60 * 1000, Number(process.env.GLOBAL_RATE_LIMIT_MAX) || 300, 'Too many requests, slow down');
