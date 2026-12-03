import http from 'http';
import { env, validateEnv } from './config/env.js';
import { connectDB, disconnectDB } from './config/db.js';
import { logger } from './config/logger.js';
import { createApp } from './app.js';
import { Plan, FeatureFlag } from './models/index.js';
import { startJobs, stopJobs } from './jobs/index.js';
import { initMonitoring } from './services/monitoring.js';
import { verifySmtp } from './services/emailService.js';
import './services/subscribers.js';

async function main() {
  validateEnv();
  await initMonitoring();
  await connectDB();
  // Make sure default plans and feature flags exist.
  await Promise.all([Plan.ensureDefaults(), FeatureFlag.ensureDefaults()]);

  const server = http.createServer(createApp());
  server.listen(env.port, () => logger.info(`TeamFlow API listening on :${env.port} (${env.nodeEnv})`));
  startJobs();
  // Non-blocking: reports whether the mail server login works, never stops the API from starting.
  if (!env.isTest) verifySmtp();

  // Graceful shutdown: stop accepting requests, finish in-flight ones, close the DB.
  let closing = false;
  const shutdown = async (signal) => {
    if (closing) return;
    closing = true;
    logger.info(`${signal} received, shutting down`);
    stopJobs();
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('unhandledRejection', (err) => logger.error({ err }, 'Unhandled promise rejection'));
}

main().catch((err) => {
  logger.fatal({ err: err.message }, 'Failed to start server');
  process.exit(1);
});