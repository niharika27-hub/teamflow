import { appEvents } from '../utils/events.js';
import { logger } from '../config/logger.js';

// EventEmitter subscribers for non-critical side effects. Currently they only log;
// this is the extension point for webhooks, analytics, etc.
appEvents.on('organisation.created', (org) => logger.info({ orgId: org._id }, 'event: organisation created'));
appEvents.on('subscription.changed', (data) => logger.info(data, 'event: subscription changed'));
