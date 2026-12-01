import mongoose from 'mongoose';
import { Organisation, Membership, Workspace, Task, UsageRecord } from '../models/index.js';
import { getPlan, isFeatureEnabled } from '../services/planService.js';
import { notify } from '../services/notificationService.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';

const isId = (v) => mongoose.isValidObjectId(v);

/**
 * Tenant isolation. Resolves the organisation for the request and verifies that the
 * authenticated user is a member of it. Non-members get 404 so the existence of other
 * organisations is not revealed.
 *
 *   scope('org')        organisation id in :id
 *   scope('workspace')  workspace id in :id  (organisation is taken from the workspace)
 *   scope('task')       task id in :id       (organisation is taken from the task)
 *
 * Unless { meter: false } is given, each request counts toward the monthly metered API quota (HTTP 429).
 */
export const scope = (kind, { meter = true } = {}) =>
  catchAsync(async (req, _res, next) => {
    const { id } = req.params;
    if (!isId(id)) throw AppError.badRequest('Invalid id', 'INVALID_ID');

    let orgId = id;
    if (kind === 'workspace') {
      const ws = await Workspace.findById(id);
      if (!ws) throw AppError.notFound('Workspace not found');
      req.workspace = ws;
      orgId = ws.organisationId;
    } else if (kind === 'task') {
      const task = await Task.findById(id);
      if (!task) throw AppError.notFound('Task not found');
      req.task = task;
      orgId = task.organisationId;
    }

    const [membership, org] = await Promise.all([
      Membership.findOne({ organisationId: orgId, userId: req.user._id }),
      Organisation.findById(orgId),
    ]);
    if (!membership) throw AppError.notFound(kind === 'org' ? 'Organisation not found' : `${kind === 'task' ? 'Task' : 'Workspace'} not found`);
    if (!org) throw AppError.notFound('Organisation not found');

    req.org = org;
    req.membership = membership;
    req.role = membership.role;

    if (meter) await meterRequest(req.org);
    next();
  });

/** Atomically count one metered API request; blocks with 429 when the monthly quota is used up. */
async function meterRequest(org) {
  const plan = await getPlan(org.plan);
  const limit = plan.limits.apiRequests;
  const rec = await UsageRecord.incrementWithinLimit(org._id, 'api_requests', 1, limit);
  if (!rec) {
    const err = AppError.tooMany(`Monthly API request limit (${limit}) reached. Upgrade your plan to continue.`, 'API_QUOTA_EXCEEDED');
    err.errors = [{ resource: 'apiRequests', limit, upgrade: true }];
    throw err;
  }
  if (rec.quantity === Math.ceil(limit * 0.8)) {
    notify({ userId: org.ownerId, organisationId: org._id, type: 'usage_warning', title: 'API usage at 80%', message: `${org.name} has used 80% of its monthly API requests.` });
  }
}

/** Role-based authorisation (runs after scope()). */
export const requireRole = (...roles) => (req, _res, next) =>
  roles.includes(req.role) ? next() : next(AppError.forbidden('Your role does not allow this action', 'INSUFFICIENT_ROLE'));

/** Feature gating: flag must be enabled for the org's plan and rollout bucket (HTTP 403 otherwise). */
export const requireFeature = (key) =>
  catchAsync(async (req, _res, next) => {
    if (!(await isFeatureEnabled(req.org, key))) {
      const err = AppError.forbidden('This feature is not available on your current plan', 'FEATURE_UNAVAILABLE');
      err.errors = [{ feature: key, upgrade: true }];
      throw err;
    }
    next();
  });
