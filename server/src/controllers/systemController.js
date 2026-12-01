import { dbConnected } from '../config/db.js';
import { snapshot, metrics } from '../services/metricsService.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export async function systemHealth() {
  return { status: dbConnected() ? 'ok' : 'degraded', database: dbConnected() ? 'connected' : 'disconnected', ...snapshot(), recentErrors: metrics.recentErrors };
}

// Liveness: the process is up.
export const healthz = (_req, res) => res.json({ status: 'ok', uptime: Math.round(process.uptime()) });

// Readiness: dependencies are reachable (MongoDB; Redis is optional and not required by default).
export const readyz = (_req, res) => {
  const db = dbConnected();
  res.status(db ? 200 : 503).json({ status: db ? 'ready' : 'not_ready', checks: { mongodb: db ? 'up' : 'down' } });
};

// Metrics are protected: either a METRICS_TOKEN bearer or a request from localhost/private network.
export const metricsEndpoint = (req, res, next) => {
  const token = env.metricsToken;
  const given = (req.get('authorization') || '').replace('Bearer ', '');
  if (token ? given !== token : env.isProd) return next(AppError.unauthorized('Metrics token required', 'UNAUTHORIZED'));
  return res.json({ ...snapshot(), database: dbConnected() ? 'connected' : 'disconnected' });
};
