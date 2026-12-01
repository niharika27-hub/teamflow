import { Plan, DEFAULT_PLANS, FeatureFlag } from '../models/index.js';
import { rolloutBucket } from '../utils/crypto.js';

// Plans change rarely but are read on every metered request, so they are cached briefly in memory.
// (Disabled in tests, which edit plan limits directly in the database.)
const TTL_MS = process.env.NODE_ENV === 'test' ? 0 : 15000;
const planCache = new Map();

/** Plan limits are read from the DB (so they are configurable); defaults are the fallback. */
export async function getPlan(slug = 'free') {
  const hit = planCache.get(slug);
  if (hit && hit.expires > Date.now()) return hit.plan;
  const plan = (await Plan.findOne({ slug }).lean()) || DEFAULT_PLANS.find((p) => p.slug === slug) || DEFAULT_PLANS[0];
  if (TTL_MS) planCache.set(slug, { plan, expires: Date.now() + TTL_MS });
  return plan;
}

export const listPlans = () => Plan.find({ isActive: true }).sort({ price: 1 }).lean();

/**
 * Feature check combining: global flag on/off, plan allow-list and
 * deterministic per-organisation rollout percentage.
 */
export async function isFeatureEnabled(org, key) {
  const flag = await FeatureFlag.findOne({ key }).lean();
  if (!flag || !flag.enabled) return false;
  if (flag.enabledForPlans?.length && !flag.enabledForPlans.includes(org.plan)) return false;
  return rolloutBucket(org._id, key) < flag.rolloutPercentage;
}

export async function listEnabledFeatures(org) {
  const flags = await FeatureFlag.find().lean();
  return flags
    .filter((f) => f.enabled && (!f.enabledForPlans?.length || f.enabledForPlans.includes(org.plan)) && rolloutBucket(org._id, f.key) < f.rolloutPercentage)
    .map((f) => f.key);
}
