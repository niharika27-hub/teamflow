import pino from 'pino';
import { env } from './env.js';

// Structured logs; secrets are redacted before they reach the output.
export const logger = pino({
  level: env.logLevel,
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.refreshToken',
      '*.currentPassword',
      '*.newPassword',
    ],
    censor: '[REDACTED]',
  },
});
