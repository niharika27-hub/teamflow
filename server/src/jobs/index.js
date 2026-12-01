import { expireTrials } from '../services/billingService.js';
import { Invitation } from '../models/index.js';
import { logger } from '../config/logger.js';

// Simple in-process scheduled jobs (no Redis required). Replace with a worker queue if you scale out.
let timers = [];

async function hourly() {
  try {
    const trials = await expireTrials();
    const inv = await Invitation.updateMany({ status: 'pending', expiresAt: { $lte: new Date() } }, { status: 'expired' });
    logger.info({ trialsExpired: trials, invitationsExpired: inv.modifiedCount }, 'Hourly job finished');
  } catch (err) {
    logger.error({ err: err.message }, 'Hourly job failed');
  }
}

export function startJobs() {
  timers.push(setInterval(hourly, 60 * 60 * 1000).unref());
}

export function stopJobs() {
  timers.forEach(clearInterval);
  timers = [];
}
