import { Membership, Invitation, Workspace, Task, UsageRecord, Organisation } from '../models/index.js';
import { getPlan } from './planService.js';
import { AppError } from '../utils/AppError.js';
import { notify } from './notificationService.js';

/** Current consumption for every metric, calculated from real DB records. */
export async function getUsage(org) {
  const plan = await getPlan(org.plan);
  const [members, workspaces, activeTasks, apiRequests] = await Promise.all([
    Membership.countDocuments({ organisationId: org._id }),
    Workspace.countDocuments({ organisationId: org._id, status: 'active' }),
    Task.countActive(org._id),
    UsageRecord.getQuantity(org._id, 'api_requests'),
  ]);
  const storageBytes = org.storageBytes || 0;
  const l = plan.limits;
  const row = (used, limit) => ({ used, limit, remaining: Math.max(0, limit - used), percent: limit ? Math.min(100, Math.round((used / limit) * 100)) : 0 });
  return {
    plan: plan.slug,
    members: row(members, l.members),
    workspaces: row(workspaces, l.workspaces),
    activeTasks: row(activeTasks, l.activeTasks),
    apiRequests: row(apiRequests, l.apiRequests),
    storage: row(Math.round(storageBytes / 1024 / 1024), l.storageMb),
  };
}

/** Monthly usage report using an aggregation pipeline. */
export function monthlyUsageReport(organisationId, months = 6) {
  const since = new Date();
  since.setUTCMonth(since.getUTCMonth() - months + 1, 1);
  since.setUTCHours(0, 0, 0, 0);
  return UsageRecord.aggregate([
    { $match: { organisationId, periodStart: { $gte: since } } },
    { $group: { _id: { month: { $dateToString: { format: '%Y-%m', date: '$periodStart' } }, metric: '$metric' }, total: { $sum: '$quantity' } } },
    { $sort: { '_id.month': 1 } },
    { $project: { _id: 0, month: '$_id.month', metric: '$_id.metric', total: 1 } },
  ]);
}

const MESSAGES = {
  members: 'team members',
  workspaces: 'workspaces',
  activeTasks: 'active tasks',
};

export function limitError(resource, limit) {
  const err = AppError.conflict(`Your plan allows ${limit} ${MESSAGES[resource]}. Upgrade your plan to add more.`, 'PLAN_LIMIT_REACHED');
  err.errors = [{ resource, limit, upgrade: true }];
  return err;
}

/**
 * Create a document only if the org stays within its limit. The document is inserted first and the
 * count verified afterwards; if concurrent requests pushed the count over the limit the new document
 * is rolled back. This prevents parallel requests from bypassing the quota.
 */
export async function createWithinLimit({ Model, countFilter, data, limit, resource }) {
  const before = await Model.countDocuments(countFilter);
  if (before >= limit) throw limitError(resource, limit);
  const doc = await Model.create(data);
  const after = await Model.countDocuments(countFilter);
  if (after > limit) {
    await Model.deleteOne({ _id: doc._id });
    throw limitError(resource, limit);
  }
  return doc;
}

/** Notify owner when usage crosses 80% (best-effort). */
export async function warnIfNearLimit(org, resource) {
  const usage = await getUsage(org);
  const u = usage[resource];
  if (u && u.limit && u.percent >= 80) {
    await notify({
      userId: org.ownerId, organisationId: org._id, type: 'usage_warning',
      title: 'Usage limit warning', message: `${org.name} has used ${u.percent}% of its ${MESSAGES[resource] || resource} quota.`,
    });
  }
}

export const countPendingInvites = (organisationId) =>
  Invitation.countDocuments({ organisationId, status: 'pending', expiresAt: { $gt: new Date() } });

export const refreshOrg = (id) => Organisation.findById(id);
