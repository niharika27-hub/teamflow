import {
  Organisation, Membership, Invitation, Workspace, Task, Subscription, UsageRecord, Notification, User, AuditLog,
} from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { getUsage } from './usageService.js';
import { getPlan } from './planService.js';
import { removeStoredFile } from '../middleware/upload.js';
import { appEvents } from '../utils/events.js';

export async function createOrganisation(user, { name, description = '' }) {
  const org = await Organisation.create({ name, description, ownerId: user._id });
  await Membership.create({ organisationId: org._id, userId: user._id, role: 'owner' });
  await Subscription.create({ organisationId: org._id, plan: 'free', status: 'none' });
  await audit({ actorId: user._id, organisationId: org._id, action: 'organisation.create', resourceType: 'organisation', resourceId: org._id, metadata: { name } });
  appEvents.emit('organisation.created', org);
  return org;
}

/** Organisations of a user, using populate() on the membership reference. */
export async function listForUser(userId) {
  const memberships = await Membership.find({ userId }).populate('organisationId', 'name slug logo plan subscriptionStatus ownerId').lean();
  return memberships
    .filter((m) => m.organisationId)
    .map((m) => ({ ...m.organisationId, role: m.role }));
}

export async function updateOrganisation(org, actor, patch) {
  const changes = {};
  for (const k of ['name', 'description']) {
    if (patch[k] !== undefined) { org[k] = patch[k]; changes[k] = patch[k]; }
  }
  await org.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'organisation.update', resourceType: 'organisation', resourceId: org._id, metadata: changes });
  return org;
}

export async function setLogo(org, actor, filename) {
  const old = org.logo;
  org.logo = filename;
  await org.save();
  await removeStoredFile('logos', old);
  await audit({ actorId: actor._id, organisationId: org._id, action: 'organisation.update', resourceType: 'organisation', resourceId: org._id, metadata: { logo: true } });
  return org;
}

export async function deleteOrganisation(org, actor) {
  const tasks = await Task.find({ organisationId: org._id, 'attachments.0': { $exists: true } }).select('attachments').lean();
  await Promise.all(tasks.flatMap((t) => t.attachments.map((a) => removeStoredFile('attachments', a.filename))));
  await removeStoredFile('logos', org.logo);
  const filter = { organisationId: org._id };
  await Promise.all([
    Membership.deleteMany(filter), Invitation.deleteMany(filter), Workspace.deleteMany(filter), Task.deleteMany(filter),
    Subscription.deleteMany(filter), UsageRecord.deleteMany(filter), Notification.deleteMany(filter),
  ]);
  await Organisation.deleteOne({ _id: org._id });
  // Audit entry is kept (platform-level record) with the org id for traceability.
  await audit({ actorId: actor._id, organisationId: org._id, action: 'organisation.delete', resourceType: 'organisation', resourceId: org._id, metadata: { name: org.name } });
}

export async function transferOwnership(org, actor, newOwnerId) {
  if (String(newOwnerId) === String(actor._id)) throw AppError.badRequest('You are already the owner', 'ALREADY_OWNER');
  const target = await Membership.findOne({ organisationId: org._id, userId: newOwnerId });
  if (!target) throw AppError.badRequest('New owner must be a member of the organisation', 'NOT_A_MEMBER');
  await Membership.updateOne({ _id: target._id }, { role: 'owner' });
  await Membership.updateOne({ organisationId: org._id, userId: actor._id }, { role: 'admin' });
  org.ownerId = newOwnerId;
  await org.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'organisation.transfer_ownership', resourceType: 'organisation', resourceId: org._id, metadata: { newOwnerId } });
  await notify({ userId: newOwnerId, organisationId: org._id, type: 'role_changed', title: 'You are now the owner', message: `You are now the owner of ${org.name}.` });
}

/** Dashboard statistics from real documents, using aggregation pipelines. */
export async function dashboard(org) {
  const orgId = org._id;
  const weekAgo = new Date(Date.now() - 6 * 86400000);
  weekAgo.setUTCHours(0, 0, 0, 0);

  const [usage, plan, statusAgg, weeklyCreated, weeklyDone, activity, subscription, apiHistory] = await Promise.all([
    getUsage(org),
    getPlan(org.plan),
    Task.aggregate([{ $match: { organisationId: orgId } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    Task.aggregate([
      { $match: { organisationId: orgId, createdAt: { $gte: weekAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
    ]),
    Task.aggregate([
      { $match: { organisationId: orgId, status: 'completed', updatedAt: { $gte: weekAgo } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$updatedAt' } }, count: { $sum: 1 } } },
    ]),
    AuditLog.find({ organisationId: orgId }).sort({ createdAt: -1 }).limit(8).populate('actorId', 'fullName avatar').lean(),
    Subscription.findOne({ organisationId: orgId }).select('-invoices').lean(),
    UsageRecord.aggregate([
      { $match: { organisationId: orgId, metric: 'api_requests' } },
      { $sort: { periodStart: -1 } }, { $limit: 6 },
      { $project: { _id: 0, month: { $dateToString: { format: '%Y-%m', date: '$periodStart' } }, total: '$quantity' } },
      { $sort: { month: 1 } },
    ]),
  ]);

  const byStatus = Object.fromEntries(statusAgg.map((s) => [s._id, s.count]));
  const totalTasks = statusAgg.reduce((n, s) => n + s.count, 0);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekAgo.getTime() + i * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const created = Object.fromEntries(weeklyCreated.map((x) => [x._id, x.count]));
  const done = Object.fromEntries(weeklyDone.map((x) => [x._id, x.count]));

  return {
    stats: {
      members: usage.members.used,
      activeWorkspaces: usage.workspaces.used,
      totalTasks,
      completedTasks: byStatus.completed || 0,
      apiRequestsThisMonth: usage.apiRequests.used,
      apiQuotaRemaining: usage.apiRequests.remaining,
    },
    subscription: { plan: plan.slug, planName: plan.name, status: org.subscriptionStatus, trialEndsAt: org.trialEndsAt, currentPeriodEnd: subscription?.currentPeriodEnd || null },
    usage,
    charts: {
      taskStatus: ['todo', 'in_progress', 'in_review', 'completed'].map((s) => ({ status: s, count: byStatus[s] || 0 })),
      weeklyActivity: days.map((day) => ({ day, created: created[day] || 0, completed: done[day] || 0 })),
      apiUsage: apiHistory,
    },
    recentActivity: activity.map((a) => ({ id: a._id, action: a.action, resourceType: a.resourceType, actor: a.actorId ? { id: a.actorId._id, fullName: a.actorId.fullName } : null, createdAt: a.createdAt })),
  };
}

export const ownerOf = (org) => User.findById(org.ownerId).select('fullName email');
