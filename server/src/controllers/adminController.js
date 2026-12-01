import mongoose from 'mongoose';
import { User, Organisation, Subscription, FeatureFlag, Membership, Plan, DEFAULT_PLANS } from '../models/index.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok, created, paginated } from '../utils/response.js';
import { parseListQuery, escapeRegex } from '../utils/pagination.js';
import { AppError } from '../utils/AppError.js';
import { audit } from '../services/auditService.js';
import { revokeAllSessions } from '../services/tokenService.js';
import { queryLogs } from './auditController.js';
import { systemHealth } from './systemController.js';

export const dashboard = catchAsync(async (_req, res) => {
  const [users, orgs, byPlan, activeSubs, plans, health] = await Promise.all([
    User.countDocuments(),
    Organisation.countDocuments(),
    Organisation.aggregate([{ $group: { _id: '$plan', count: { $sum: 1 } } }]),
    Organisation.countDocuments({ subscriptionStatus: { $in: ['active', 'trialing', 'past_due'] }, plan: { $ne: 'free' } }),
    Plan.find().lean(),
    systemHealth(),
  ]);
  const price = Object.fromEntries((plans.length ? plans : DEFAULT_PLANS).map((p) => [p.slug, p.price]));
  const counts = Object.fromEntries(byPlan.map((p) => [p._id, p.count]));
  // MRR estimate: only organisations with an active (paid) subscription count.
  const paying = await Organisation.aggregate([
    { $match: { subscriptionStatus: { $in: ['active', 'past_due'] }, plan: { $ne: 'free' } } },
    { $group: { _id: '$plan', count: { $sum: 1 } } },
  ]);
  const mrr = paying.reduce((sum, p) => sum + p.count * (price[p._id] || 0), 0);
  ok(res, {
    totalUsers: users,
    totalOrganisations: orgs,
    activeSubscriptions: activeSubs,
    freeOrganisations: counts.free || 0,
    paidOrganisations: (counts.pro || 0) + (counts.business || 0),
    estimatedMrr: mrr,
    currency: 'INR',
    health,
    recentErrors: health.recentErrors,
  });
});

export const users = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, ['createdAt', 'fullName', 'email', 'lastLogin']);
  const filter = {};
  if (q.search) { const rx = new RegExp(escapeRegex(q.search), 'i'); filter.$or = [{ fullName: rx }, { email: rx }]; }
  if (req.query.status === 'active') filter.isActive = true;
  if (req.query.status === 'suspended') filter.isActive = false;
  if (req.query.role) filter.globalRole = req.query.role;
  const [items, total] = await Promise.all([
    // Exclude legacy 2FA fields while older database records may still contain them.
    User.find(filter).select('-passwordHash -isTwoFactorEnabled -encryptedTwoFactorSecret -__v').sort(q.sort).skip(q.skip).limit(q.limit).lean(),
    User.countDocuments(filter),
  ]);
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const setUserStatus = catchAsync(async (req, res) => {
  const target = await User.findById(req.params.id);
  if (!target) throw AppError.notFound('User not found');
  if (String(target._id) === String(req.user._id)) throw AppError.badRequest('You cannot suspend your own account', 'SELF_SUSPEND');
  if (target.globalRole === 'superadmin') throw AppError.forbidden('Super admins cannot be suspended here', 'FORBIDDEN');
  target.isActive = !!req.body.isActive;
  await target.save();
  if (!target.isActive) await revokeAllSessions(target._id); // safe suspension: end every session
  await audit({ actorId: req.user._id, action: target.isActive ? 'admin.user_reactivate' : 'admin.user_suspend', resourceType: 'user', resourceId: target._id });
  ok(res, { user: target }, target.isActive ? 'User reactivated' : 'User suspended');
});

export const organisations = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, ['createdAt', 'name']);
  const filter = {};
  if (q.search) filter.name = new RegExp(escapeRegex(q.search), 'i');
  if (req.query.plan) filter.plan = req.query.plan;
  const [items, total] = await Promise.all([
    Organisation.find(filter).sort(q.sort).skip(q.skip).limit(q.limit).populate('ownerId', 'fullName email').lean(),
    Organisation.countDocuments(filter),
  ]);
  const counts = await Membership.aggregate([
    { $match: { organisationId: { $in: items.map((o) => o._id) } } },
    { $group: { _id: '$organisationId', n: { $sum: 1 } } },
  ]);
  const map = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  paginated(res, items.map((o) => ({ ...o, memberCount: map[String(o._id)] || 0 })), { page: q.page, limit: q.limit, total });
});

export const subscriptions = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, ['createdAt', 'updatedAt']);
  const filter = {};
  if (req.query.plan) filter.plan = req.query.plan;
  if (req.query.status) filter.status = req.query.status;
  const [items, total] = await Promise.all([
    Subscription.find(filter).select('-invoices').sort(q.sort).skip(q.skip).limit(q.limit).populate('organisationId', 'name slug').lean(),
    Subscription.countDocuments(filter),
  ]);
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const listFlags = catchAsync(async (_req, res) => ok(res, { flags: await FeatureFlag.find().sort({ key: 1 }).lean() }));

export const createFlag = catchAsync(async (req, res) => {
  const flag = await FeatureFlag.create(req.body);
  await audit({ actorId: req.user._id, action: 'admin.flag_create', resourceType: 'feature_flag', resourceId: flag._id, metadata: { key: flag.key } });
  created(res, { flag }, 'Feature flag created');
});

export const updateFlag = catchAsync(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw AppError.badRequest('Invalid id', 'INVALID_ID');
  const flag = await FeatureFlag.findById(req.params.id);
  if (!flag) throw AppError.notFound('Feature flag not found');
  for (const k of ['description', 'enabled', 'enabledForPlans', 'rolloutPercentage']) if (req.body[k] !== undefined) flag[k] = req.body[k];
  await flag.save();
  await audit({ actorId: req.user._id, action: 'admin.flag_update', resourceType: 'feature_flag', resourceId: flag._id, metadata: { key: flag.key, enabled: flag.enabled, rollout: flag.rolloutPercentage } });
  ok(res, { flag }, 'Feature flag updated');
});

export const auditLogs = catchAsync(async (req, res) => {
  const { items, total, page, limit } = await queryLogs({}, req.query);
  paginated(res, items, { page, limit, total });
});

export const health = catchAsync(async (_req, res) => ok(res, await systemHealth()));
