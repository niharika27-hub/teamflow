import Stripe from 'stripe';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { Organisation, Subscription, BillingEvent, Plan } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { getPlan } from './planService.js';
import { getUsage } from './usageService.js';
import {
  cancelPaypalSubscription,
  completePaypalCheckout,
  paypalEnabled,
  paypalManagementUrl,
  processPaypalWebhook as handlePaypalWebhook,
  startPaypalSubscription,
} from './paypalService.js';

const PAID = ['pro', 'business'];
const RANK = { free: 0, pro: 1, business: 2 };

let stripeClient = null;
export const stripeEnabled = () => !!env.stripe.secretKey;
export function getStripe() {
  if (!stripeEnabled()) return null;
  if (!stripeClient) stripeClient = new Stripe(env.stripe.secretKey);
  return stripeClient;
}

export function getBillingProvider() {
  const provider = env.billingProvider;
  if (!['auto', 'stripe', 'paypal', 'simulator'].includes(provider)) {
    throw new AppError('BILLING_PROVIDER must be auto, stripe, paypal, or simulator', 503, 'BILLING_UNAVAILABLE');
  }
  if (provider === 'stripe') return stripeEnabled() ? 'stripe' : 'unavailable';
  if (provider === 'paypal') return paypalEnabled() ? 'paypal' : 'unavailable';
  if (provider === 'simulator') return env.billingSimulation ? 'simulator' : 'unavailable';
  if (stripeEnabled()) return 'stripe';
  if (paypalEnabled()) return 'paypal';
  return env.billingSimulation ? 'simulator' : 'unavailable';
}

async function priceIdFor(plan) {
  const fromEnv = env.stripe.prices[plan];
  if (fromEnv) return fromEnv;
  return (await Plan.findOne({ slug: plan }).lean())?.stripePriceId || null;
}

async function planFromPrice(priceId) {
  if (priceId && priceId === env.stripe.prices.pro) return 'pro';
  if (priceId && priceId === env.stripe.prices.business) return 'business';
  const p = priceId ? await Plan.findOne({ stripePriceId: priceId }).lean() : null;
  return p?.slug || null;
}

export async function getSubscription(org) {
  await expireTrialFor(org);
  const [sub, plan] = await Promise.all([Subscription.findOne({ organisationId: org._id }).select('-invoices').lean(), getPlan(org.plan)]);
  const provider = getBillingProvider();
  const currentProvider = sub?.provider || (sub?.simulated ? 'simulator' : sub?.paypalSubscriptionId ? 'paypal' : sub?.stripeSubscriptionId ? 'stripe' : provider);
  const paypalPricing = currentProvider === 'paypal';
  return {
    plan: {
      slug: plan.slug,
      name: plan.name,
      price: paypalPricing ? (plan.slug === 'free' ? 0 : Number(env.paypal.prices[plan.slug])) : plan.price,
      currency: paypalPricing ? env.paypal.currency.toUpperCase() : plan.currency,
      limits: plan.limits,
      features: plan.features,
    },
    status: org.subscriptionStatus,
    trialEndsAt: org.trialEndsAt,
    currentPeriodEnd: sub?.currentPeriodEnd || null,
    nextBillingDate: sub?.status === 'active' && !sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : null,
    cancelAtPeriodEnd: sub?.cancelAtPeriodEnd || false,
    simulated: sub?.simulated || false,
    paypalEnvironment: currentProvider === 'paypal' ? env.paypal.environment : null,
    billingMode: currentProvider,
  };
}

export async function getInvoices(org) {
  const sub = await Subscription.findOne({ organisationId: org._id }).select('invoices').lean();
  return (sub?.invoices || []).slice().sort((a, b) => new Date(b.paidAt) - new Date(a.paidAt));
}

/** A downgrade is blocked while current usage exceeds the target plan's limits. */
async function assertFitsPlan(org, targetSlug) {
  const target = await getPlan(targetSlug);
  const usage = await getUsage(org);
  const over = ['members', 'workspaces', 'activeTasks']
    .filter((k) => usage[k].used > target.limits[k])
    .map((k) => `${k} (${usage[k].used}/${target.limits[k]})`);
  if (over.length) {
    throw AppError.conflict(`Reduce your usage before downgrading: ${over.join(', ')}`, 'DOWNGRADE_BLOCKED');
  }
}

async function applyPlan(org, actor, { plan, status, trialEndsAt = null, simulated = false, provider = simulated ? 'simulator' : null, periodDays = 30 }) {
  const previous = org.plan;
  org.plan = plan;
  org.subscriptionStatus = status;
  if (trialEndsAt) org.trialEndsAt = trialEndsAt;
  await org.save();
  const now = new Date();
  await Subscription.findOneAndUpdate(
    { organisationId: org._id },
    { plan, status, simulated, provider, cancelAtPeriodEnd: false, currentPeriodStart: now, currentPeriodEnd: trialEndsAt || new Date(now.getTime() + periodDays * 86400000) },
    { upsert: true, returnDocument: 'after' }
  );
  const action = plan === 'free' ? 'subscription.cancel' : RANK[plan] >= RANK[previous] ? 'subscription.upgrade' : 'subscription.downgrade';
  await audit({ actorId: actor?._id, organisationId: org._id, action, resourceType: 'subscription', resourceId: org._id, metadata: { from: previous, to: plan, status, simulated } });
  await notify({ userId: org.ownerId, organisationId: org._id, type: 'subscription', title: 'Subscription updated', message: `${org.name} is now on the ${plan} plan.` });
}

export async function startCheckout(org, user, { plan, trial = false }) {
  if (!PAID.includes(plan) && plan !== 'free') throw AppError.badRequest('Unknown plan', 'INVALID_PLAN');
  if (plan === 'free') return cancelSubscription(org, user);
  if (plan === org.plan && org.subscriptionStatus !== 'canceled') throw AppError.conflict('You are already on this plan', 'ALREADY_ON_PLAN');
  if (RANK[plan] < RANK[org.plan]) await assertFitsPlan(org, plan);
  if (trial && org.trialEndsAt) throw AppError.conflict('The free trial was already used for this organisation', 'TRIAL_USED');

  const provider = getBillingProvider();
  const currentSubscription = await Subscription.findOne({ organisationId: org._id });
  const currentProvider = currentSubscription?.provider || (currentSubscription?.stripeSubscriptionId ? 'stripe' : currentSubscription?.paypalSubscriptionId ? 'paypal' : null);
  if (provider === 'paypal' && currentProvider === 'stripe' && ['active', 'trialing', 'past_due'].includes(currentSubscription.status)) {
    throw AppError.conflict('Cancel the active Stripe subscription before switching to PayPal', 'BILLING_PROVIDER_CONFLICT');
  }
  if (provider === 'stripe' && currentProvider === 'paypal' && ['active', 'trialing', 'past_due'].includes(currentSubscription.status)) {
    throw AppError.conflict('Cancel the active PayPal subscription before switching to Stripe', 'BILLING_PROVIDER_CONFLICT');
  }
  if (provider === 'paypal' && currentProvider === 'paypal' && currentSubscription.status === 'past_due') {
    throw AppError.conflict('Resolve or cancel the past-due PayPal subscription before starting another', 'BILLING_PROVIDER_CONFLICT');
  }
  if (provider === 'paypal') return startPaypalSubscription(org, { plan, trial });
  if (provider === 'stripe') {
    const stripe = getStripe();
    const priceId = await priceIdFor(plan);
    if (!priceId) throw new AppError('Stripe price is not configured for this plan', 503, 'BILLING_UNAVAILABLE');
    if (!org.stripeCustomerId) {
      const customer = await stripe.customers.create({ name: org.name, email: user.email, metadata: { organisationId: String(org._id) } });
      org.stripeCustomerId = customer.id;
      await org.save();
    }
    const sub = await Subscription.findOne({ organisationId: org._id });
    // Existing paid subscription: switch the price in place (proration handled by Stripe).
    if (sub?.stripeSubscriptionId && ['active', 'trialing'].includes(sub.status)) {
      const current = await stripe.subscriptions.retrieve(sub.stripeSubscriptionId);
      await stripe.subscriptions.update(sub.stripeSubscriptionId, {
        items: [{ id: current.items.data[0].id, price: priceId }], cancel_at_period_end: false, proration_behavior: 'create_prorations',
      });
      return { updated: true }; // webhook will sync the new plan
    }
    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      customer: org.stripeCustomerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${env.clientUrl}/app/${org._id}/billing?checkout=success`,
      cancel_url: `${env.clientUrl}/app/${org._id}/billing?checkout=cancelled`,
      metadata: { organisationId: String(org._id), plan },
      subscription_data: { metadata: { organisationId: String(org._id), plan }, ...(trial ? { trial_period_days: env.trialDays } : {}) },
    });
    return { url: session.url };
  }

  if (provider === 'simulator') {
    const trialEndsAt = trial ? new Date(Date.now() + env.trialDays * 86400000) : null;
    await applyPlan(org, user, { plan, status: trial ? 'trialing' : 'active', trialEndsAt, simulated: true });
    if (!trial) {
      const price = (await getPlan(plan)).price;
      await Subscription.updateOne({ organisationId: org._id }, { $push: { invoices: { invoiceId: `SIM-${Date.now()}`, amount: price * 100, currency: 'inr', status: 'paid', description: `Simulated ${plan} plan (dev only)` } } });
    }
    return { simulated: true };
  }
  throw new AppError('Billing is not configured on this server', 503, 'BILLING_UNAVAILABLE');
}

export async function openPortal(org) {
  const sub = await Subscription.findOne({ organisationId: org._id });
  if (sub?.provider === 'paypal' && sub.paypalSubscriptionId) return { url: paypalManagementUrl() };
  const stripe = getStripe();
  if (!stripe || !org.stripeCustomerId) throw AppError.badRequest('No Stripe billing account exists for this organisation yet', 'NO_BILLING_ACCOUNT');
  const session = await stripe.billingPortal.sessions.create({ customer: org.stripeCustomerId, return_url: `${env.clientUrl}/app/${org._id}/billing` });
  return { url: session.url };
}

export async function cancelSubscription(org, user) {
  if (org.plan === 'free') throw AppError.conflict('You are on the free plan', 'ALREADY_ON_PLAN');
  await assertFitsPlan(org, 'free');
  const stripe = getStripe();
  const sub = await Subscription.findOne({ organisationId: org._id });
  if (sub?.provider === 'paypal' && sub.paypalSubscriptionId && ['active', 'trialing', 'past_due'].includes(sub.status)) {
    if (!paypalEnabled()) throw new AppError('PayPal credentials are required to cancel this subscription', 503, 'BILLING_UNAVAILABLE');
    await cancelPaypalSubscription(sub.paypalSubscriptionId);
    await Subscription.updateOne(
      { organisationId: org._id },
      { $set: { pendingPaypalSubscriptionId: null, pendingPaypalPlan: null, pendingPaypalTrial: false } }
    );
    await applyPlan(org, user, { plan: 'free', status: 'canceled', simulated: false, provider: 'paypal' });
    return { canceled: true };
  }
  if (stripe && sub?.provider !== 'paypal' && sub?.stripeSubscriptionId) {
    await stripe.subscriptions.update(sub.stripeSubscriptionId, { cancel_at_period_end: true });
    sub.cancelAtPeriodEnd = true;
    await sub.save();
    await audit({ actorId: user._id, organisationId: org._id, action: 'subscription.cancel_scheduled', resourceType: 'subscription', resourceId: org._id });
    return { cancelAtPeriodEnd: true };
  }
  await applyPlan(org, user, { plan: 'free', status: 'canceled', simulated: !!sub?.simulated });
  return { canceled: true };
}

export async function finishPaypalCheckout(org, subscriptionId) {
  return completePaypalCheckout(org, subscriptionId);
}

export async function processPaypalWebhook(headers, event) {
  return handlePaypalWebhook(headers, event);
}

/** Revert trials that ended without a payment method (simulator or Stripe without webhook delivery). */
export async function expireTrialFor(org) {
  if (org.subscriptionStatus === 'trialing' && org.trialEndsAt && org.trialEndsAt < new Date()) {
    const sub = await Subscription.findOne({ organisationId: org._id });
    if (!sub?.stripeSubscriptionId && !sub?.paypalSubscriptionId) {
      await applyPlan(org, null, { plan: 'free', status: 'canceled', simulated: true });
      await notify({ userId: org.ownerId, organisationId: org._id, type: 'subscription', title: 'Trial ended', message: 'Your trial has ended and the organisation is back on the free plan.' });
    }
  }
}

export async function expireTrials() {
  const orgs = await Organisation.find({ subscriptionStatus: 'trialing', trialEndsAt: { $lt: new Date() } });
  for (const o of orgs) {
     
    await expireTrialFor(o);
  }
  return orgs.length;
}

/* ------------------------------- webhooks ------------------------------- */

const STATUS_MAP = { trialing: 'trialing', active: 'active', past_due: 'past_due', unpaid: 'past_due', canceled: 'canceled', incomplete_expired: 'canceled' };
const toDate = (s) => (s ? new Date(s * 1000) : null);

async function findOrgForStripeObject(obj) {
  const orgId = obj.metadata?.organisationId;
  if (orgId) return Organisation.findById(orgId);
  if (obj.customer) return Organisation.findOne({ stripeCustomerId: typeof obj.customer === 'string' ? obj.customer : obj.customer.id });
  return null;
}

async function syncSubscription(stripeSub, { deleted = false } = {}) {
  const org = await findOrgForStripeObject(stripeSub);
  if (!org) { logger.warn({ id: stripeSub.id }, 'Webhook: no organisation for subscription'); return; }
  const item = stripeSub.items?.data?.[0];
  const priceId = item?.price?.id;
  const plan = (await planFromPrice(priceId)) || stripeSub.metadata?.plan || org.plan;
  const status = deleted ? 'canceled' : STATUS_MAP[stripeSub.status];
  if (!status) return; // e.g. "incomplete": wait for the next event
  const finalPlan = status === 'canceled' ? 'free' : plan;
  const previous = org.plan;
  org.plan = finalPlan;
  org.subscriptionStatus = status;
  if (stripeSub.trial_end) org.trialEndsAt = toDate(stripeSub.trial_end);
  if (!org.stripeCustomerId && stripeSub.customer) org.stripeCustomerId = typeof stripeSub.customer === 'string' ? stripeSub.customer : stripeSub.customer.id;
  await org.save();
  await Subscription.findOneAndUpdate(
    { organisationId: org._id },
    {
      stripeSubscriptionId: stripeSub.id, stripePriceId: priceId || null, plan: finalPlan, status,
      provider: 'stripe',
      currentPeriodStart: toDate(item?.current_period_start ?? stripeSub.current_period_start),
      currentPeriodEnd: toDate(item?.current_period_end ?? stripeSub.current_period_end),
      cancelAtPeriodEnd: !!stripeSub.cancel_at_period_end, simulated: false,
    },
    { upsert: true }
  );
  if (previous !== finalPlan) {
    await audit({ organisationId: org._id, action: RANK[finalPlan] >= RANK[previous] ? 'subscription.upgrade' : 'subscription.downgrade', resourceType: 'subscription', resourceId: org._id, metadata: { from: previous, to: finalPlan, source: 'stripe' } });
    await notify({ userId: org.ownerId, organisationId: org._id, type: 'subscription', title: 'Subscription updated', message: `${org.name} is now on the ${finalPlan} plan.` });
  }
}

async function recordInvoice(invoice, status) {
  const org = await findOrgForStripeObject(invoice);
  if (!org) return;
  await Subscription.updateOne(
    { organisationId: org._id },
    { $pull: { invoices: { invoiceId: invoice.id } } }
  );
  await Subscription.updateOne(
    { organisationId: org._id },
    { $push: { invoices: { invoiceId: invoice.id, amount: invoice.amount_paid || invoice.amount_due, currency: invoice.currency, status, description: invoice.description || `Invoice ${invoice.number || invoice.id}`, hostedUrl: invoice.hosted_invoice_url || null, paidAt: toDate(invoice.created) || new Date() } } }
  );
  if (status === 'failed') {
    org.subscriptionStatus = 'past_due';
    await org.save();
    await Subscription.updateOne({ organisationId: org._id }, { status: 'past_due' });
    await notify({ userId: org.ownerId, organisationId: org._id, type: 'subscription', title: 'Payment failed', message: 'We could not process your last payment. Please update your payment method.' });
    await audit({ organisationId: org._id, action: 'subscription.payment_failed', resourceType: 'subscription', resourceId: org._id });
  }
}

async function handleEvent(event) {
  const obj = event.data.object;
  switch (event.type) {
    case 'checkout.session.completed': {
      const org = await findOrgForStripeObject(obj);
      if (org && !org.stripeCustomerId && obj.customer) { org.stripeCustomerId = obj.customer; await org.save(); }
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': await syncSubscription(obj); break;
    case 'customer.subscription.deleted': await syncSubscription(obj, { deleted: true }); break;
    case 'invoice.paid':
    case 'invoice.payment_succeeded': await recordInvoice(obj, 'paid'); break;
    case 'invoice.payment_failed': await recordInvoice(obj, 'failed'); break;
    default: break; // ignore other events
  }
}

/** Verifies the signature (needs the RAW body) and processes the event exactly once. */
export async function processWebhook(rawBody, signature) {
  const stripe = getStripe() || new Stripe('sk_not_configured');
  if (!env.stripe.webhookSecret) throw new AppError('Webhook secret is not configured', 503, 'BILLING_UNAVAILABLE');
  let event;
  try {
    event = stripe.webhooks.constructEvent(rawBody, signature, env.stripe.webhookSecret);
  } catch {
    throw AppError.badRequest('Invalid webhook signature', 'INVALID_SIGNATURE');
  }
  // Idempotency: the unique index on stripeEventId rejects the second delivery of the same event.
  try {
    await BillingEvent.create({ stripeEventId: event.id, eventType: event.type });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const existing = await BillingEvent.findOne({ stripeEventId: event.id });
    if (existing.processingStatus === 'processed') return { duplicate: true };
  }
  try {
    await handleEvent(event);
    await BillingEvent.updateOne({ stripeEventId: event.id }, { processingStatus: 'processed', processedAt: new Date() });
  } catch (err) {
    await BillingEvent.updateOne({ stripeEventId: event.id }, { processingStatus: 'failed' });
    logger.error({ err: err.message, type: event.type }, 'Webhook processing failed');
    throw err; // non-2xx so Stripe retries
  }
  return { duplicate: false };
}
