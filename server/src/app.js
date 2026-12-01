import crypto from 'crypto';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import api from './routes/index.js';
import * as billing from './controllers/billingController.js';
import { healthz, readyz, metricsEndpoint } from './controllers/systemController.js';
import { sanitizeInput } from './middleware/sanitize.js';
import { globalLimiter } from './middleware/rateLimit.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { recordRequest } from './services/metricsService.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Nginx

  // Request logging with a request id; secrets are redacted by the logger config.
  app.use(pinoHttp({
    logger,
    genReqId: (req) => req.headers['x-request-id'] || crypto.randomUUID(),
    serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url.split('?')[0] }), res: (r) => ({ statusCode: r.statusCode }) },
  }));
  app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.setHeader('X-Request-Id', req.id);
    res.on('finish', () => recordRequest(Number(process.hrtime.bigint() - start) / 1e6, res.statusCode));
    next();
  });

  // Require HTTPS in production (TLS terminates at Nginx, which sets X-Forwarded-Proto).
  if (env.isProd) {
    app.use((req, res, next) => {
      if (req.path === '/healthz' || req.path === '/readyz' || req.secure) return next();
      return res.status(426).json({ success: false, message: 'HTTPS required', errors: [], code: 'HTTPS_REQUIRED' });
    });
  }

  app.use(helmet());
  const origins = env.clientUrl.split(',').map((s) => s.trim());
  app.use(cors({ origin: (origin, cb) => (!origin || origins.includes(origin) ? cb(null, true) : cb(null, false)), credentials: true }));
  app.use(compression());

  // System endpoints (outside /api/v1)
  app.get('/healthz', healthz);
  app.get('/readyz', readyz);
  app.get('/metrics', metricsEndpoint);

  // Stripe needs the RAW body to verify signatures, so this route is mounted BEFORE express.json().
  app.post('/api/v1/billing/webhook', express.raw({ type: 'application/json', limit: '1mb' }), billing.webhook);
  app.post('/api/v1/billing/paypal/webhook', express.json({ limit: '1mb' }), billing.paypalWebhook);

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeInput);
  app.use('/api/v1', globalLimiter, api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
