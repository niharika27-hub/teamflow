import { Notification } from '../models/index.js';
import { logger } from '../config/logger.js';

export async function notify({ userId, organisationId = null, type = 'system', title, message = '' }) {
  try {
    return await Notification.create({ userId, organisationId, type, title, message });
  } catch (err) {
    logger.error({ err: err.message }, 'Failed to create notification');
    return null;
  }
}

export const notifyMany = (userIds, payload) => Promise.all(userIds.map((userId) => notify({ ...payload, userId })));
