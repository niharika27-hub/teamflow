import { AuditLog } from '../models/index.js';
import { logger } from '../config/logger.js';

const FORBIDDEN_KEYS = /pass|token|secret|card|authorization|cookie/i;

// Strip anything that looks like a secret from metadata before it is stored.
function safeMetadata(meta = {}) {
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    if (FORBIDDEN_KEYS.test(k)) continue;
    out[k] = typeof v === 'object' && v !== null && !(v instanceof Date) ? safeMetadata(v) : v;
  }
  return out;
}

/** Record an audit event. Never throws: auditing must not break the main operation. */
export async function audit({ actorId = null, organisationId = null, action, resourceType = null, resourceId = null, metadata = {} }) {
  try {
    await AuditLog.create({
      actorId, organisationId, action, resourceType,
      resourceId: resourceId ? String(resourceId) : null,
      metadata: safeMetadata(metadata),
    });
  } catch (err) {
    logger.error({ err: err.message, action }, 'Failed to write audit log');
  }
}
