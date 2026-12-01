import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

// Optional error monitoring. When SENTRY_DSN is not set (or the package is not installed) everything here is a no-op,
// so the application runs normally without any external monitoring service.
let sentry = null;

export async function initMonitoring() {
  if (!env.sentryDsn) return;
  try {
    sentry = await import('@sentry/node');
    sentry.init({ dsn: env.sentryDsn, environment: env.nodeEnv, sendDefaultPii: false });
    logger.info('Sentry error monitoring enabled');
  } catch (err) {
    sentry = null;
    logger.warn({ err: err.message }, 'SENTRY_DSN is set but Sentry could not be initialised; continuing without it');
  }
}

export function captureException(err, context = {}) {
  try {
    sentry?.captureException(err, { extra: context });
  } catch { /* monitoring must never break request handling */ }
}
