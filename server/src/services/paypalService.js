import crypto from 'crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { BillingEvent, Organisation, Plan, Subscription } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';

const ZERO_DECIMAL_CURRENCIES = new Set(['HUF', 'JPY', 'TWD']);
let cachedToken = null;
let tokenExpiresAt = 0;

export const paypalEnabled = () => !!(env.paypal.clientId && env.paypal.clientSecret);

function apiBase() {
  if (env.paypal.environment === 'sandbox') return 'https://api-m.sandbox.paypal.com';
  if (env.paypal.environment === 'live') return 'https://api-m.paypal.com';
  throw new AppError('PAYPAL_ENV must be sandbox or live', 503, 'BILLING_UNAVAILABLE');
}

async function getAccessToken() {
  if (!paypalEnabled()) throw new AppError('PayPal credentials are not configured', 503, 'BILLING_UNAVAILABLE');
  if (cachedToken && tokenExpiresAt > Date.now() + 30000) return cachedToken;

  const credentials = Buffer.from(`${env.paypal.clientId}:${env.paypal.clientSecret}`).toString('base64');
  const response = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    logger.error({ status: response.status, error: data.error }, 'PayPal OAuth request failed');
    throw new AppError('Could not authenticate with PayPal', 502, 'PAYPAL_REQUEST_FAILED');
  }
  cachedToken = data.access_token;
  tokenExpiresAt = Date.now() + Number(data.expires_in || 0) * 1000;
  return cachedToken;
}

async function paypalRequest(path, { method = 'GET', body, requestId } = {}) {
  const headers = { Authorization: `Bearer ${await getAccessToken()}`, 'Content-Type': 'application/json' };
  if (requestId) headers['PayPal-Request-Id'] = requestId;
  const response = await fetch(`${apiBase()}${path}`, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    logger.error({ status: response.status, name: data.name }, 'PayPal API request failed');
    throw new AppError('PayPal billing request failed', 502, 'PAYPAL_REQUEST_FAILED');
  }
  return data;
}

function priceFor(slug) {
  const currency = env.paypal.currency.toUpperCase();
  const value = env.paypal.prices[slug];
  const decimalPlaces = ZERO_DECIMAL_CURRENCIES.has(currency) ? 0 : 2;
  const format = decimalPlaces ? new RegExp(`^\\d+(?:\\.\\d{1,${decimalPlaces}})?$`) : /^\d+$/;
  if (!value || !format.test(value) || Number(value) <= 0) {
    throw new AppError(`Invalid PayPal price configured for ${slug}`, 503, 'BILLING_UNAVAILABLE');
  }
  return { currency, value: Number(value).toFixed(decimalPlaces) };
}

async function getPaypalPlanId(slug, trial) {
  const plan = await Plan.findOne({ slug });
  if (!plan) throw AppError.badRequest('Unknown plan', 'INVALID_PLAN');
  const { currency, value } = priceFor(slug);
  const planIdField = trial ? 'paypalTrialPlanId' : 'paypalPlanId';
  const storedPriceMatches = plan.paypalCurrency === currency && plan.paypalPrice === value;
  if (plan[planIdField] && storedPriceMatches) return plan[planIdField];

  let productId = plan.paypalProductId;
  if (!productId) {
    const product = await paypalRequest('/v1/catalogs/products', {
      method: 'POST',
      requestId: crypto.randomUUID(),
      body: {
        name: `TeamFlow ${plan.name}`,
        description: `${plan.name} monthly organisation subscription`,
        type: 'SERVICE',
        category: 'SOFTWARE',
      },
    });
    productId = product.id;
    plan.paypalProductId = productId;
    await plan.save();
  }

  const billingCycles = [];
  if (trial) {
    billingCycles.push({
      frequency: { interval_unit: 'DAY', interval_count: env.trialDays },
      tenure_type: 'TRIAL',
      sequence: 1,
      total_cycles: 1,
      pricing_scheme: { fixed_price: { value: '0', currency_code: currency } },
    });
  }
  billingCycles.push({
    frequency: { interval_unit: 'MONTH', interval_count: 1 },
    tenure_type: 'REGULAR',
    sequence: trial ? 2 : 1,
    total_cycles: 0,
    pricing_scheme: { fixed_price: { value, currency_code: currency } },
  });
  const paypalPlan = await paypalRequest('/v1/billing/plans', {
    method: 'POST',
    requestId: crypto.randomUUID(),
    body: {
      product_id: productId,
      name: `TeamFlow ${plan.name}${trial ? ' Trial' : ''}`,
      description: `${plan.name} monthly organisation subscription`,
      billing_cycles: billingCycles,
      payment_preferences: {
        auto_bill_outstanding: true,
        setup_fee_failure_action: 'CANCEL',
        payment_failure_threshold: 3,
      },
    },
  });
  await paypalRequest(`/v1/billing/plans/${encodeURIComponent(paypalPlan.id)}/activate`, {
    method: 'POST',
    requestId: crypto.randomUUID(),
  });

  plan.paypalProductId = productId;
  plan[planIdField] = paypalPlan.id;
  plan.paypalCurrency = currency;
  plan.paypalPrice = value;
  await plan.save();
  return paypalPlan.id;
}

export async function startPaypalSubscription(org, { plan, trial = false }) {
  const planId = await getPaypalPlanId(plan, trial);
  const current = await Subscription.findOne({ organisationId: org._id });
  let result;
  if (current?.provider === 'paypal' && current.paypalSubscriptionId && ['active', 'trialing'].includes(current.status)) {
    result = await paypalRequest(`/v1/billing/subscriptions/${encodeURIComponent(current.paypalSubscriptionId)}/revise`, {
      method: 'POST',
      requestId: crypto.randomUUID(),
      body: { plan_id: planId },
    });
  } else {
    result = await paypalRequest('/v1/billing/subscriptions', {
      method: 'POST',
      requestId: crypto.randomUUID(),
      body: {
        plan_id: planId,
        custom_id: String(org._id),
        application_context: {
          brand_name: 'TeamFlow',
          user_action: 'SUBSCRIBE_NOW',
          return_url: `${env.clientUrl}/app/${org._id}/billing?provider=paypal&checkout=success`,
          cancel_url: `${env.clientUrl}/app/${org._id}/billing?provider=paypal&checkout=cancelled`,
        },
      },
    });
  }

  const subscriptionId = result.id || current?.paypalSubscriptionId;
  const approvalUrl = result.links?.find((link) => link.rel === 'approve')?.href;
  if (!subscriptionId || !approvalUrl) {
    logger.error({ status: result.status }, 'PayPal did not return an approval link');
    throw new AppError('PayPal did not return a subscription approval link', 502, 'PAYPAL_REQUEST_FAILED');
  }
  await Subscription.findOneAndUpdate(
    { organisationId: org._id },
    { $set: { pendingPaypalSubscriptionId: subscriptionId, pendingPaypalPlan: plan, pendingPaypalTrial: trial } },
    { upsert: true }
  );
  return { url: approvalUrl };
}

export async function getPaypalSubscription(id) {
  return paypalRequest(`/v1/billing/subscriptions/${encodeURIComponent(id)}`);
}

export async function completePaypalCheckout(org, id) {
  const subscription = await Subscription.findOne({
    organisationId: org._id,
    pendingPaypalSubscriptionId: id,
  });
  if (!subscription) throw AppError.badRequest('PayPal subscription does not match this checkout', 'INVALID_PAYPAL_SUBSCRIPTION');
  const details = await getPaypalSubscription(id);
  if (details.custom_id !== String(org._id)) {
    throw AppError.badRequest('PayPal subscription does not match this organisation', 'INVALID_PAYPAL_SUBSCRIPTION');
  }
  await syncPaypalSubscription(details);
  return { pending: !['ACTIVE', 'CANCELLED', 'EXPIRED', 'SUSPENDED'].includes(details.status) };
}

async function syncPaypalSubscription(details) {
  const id = details.id;
  const subscription = await Subscription.findOne({
    $or: [{ paypalSubscriptionId: id }, { pendingPaypalSubscriptionId: id }],
  });
  const orgId = details.custom_id || subscription?.organisationId;
  const org = orgId ? await Organisation.findById(orgId) : null;
  if (!org || !subscription || String(subscription.organisationId) !== String(org._id)) {
    logger.warn({ id }, 'PayPal webhook: no matching organisation subscription');
    return;
  }
  if ((subscription.paypalSubscriptionId && subscription.paypalSubscriptionId !== id)
    || (subscription.pendingPaypalSubscriptionId && subscription.pendingPaypalSubscriptionId !== id)) return;

  const targetPlan = subscription.pendingPaypalSubscriptionId === id
    ? subscription.pendingPaypalPlan
    : (await Plan.findOne({ $or: [{ paypalPlanId: details.plan_id }, { paypalTrialPlanId: details.plan_id }] }))?.slug;
  const statuses = { ACTIVE: 'active', SUSPENDED: 'past_due', CANCELLED: 'canceled', EXPIRED: 'canceled' };
  let status = statuses[details.status];
  if (!status) return;
  const trialStillRunning = status === 'active'
    && (subscription.pendingPaypalTrial || (subscription.status === 'trialing' && org.trialEndsAt > new Date()));
  if (trialStillRunning) status = 'trialing';

  const previous = org.plan;
  const canceled = status === 'canceled';
  const finalPlan = canceled ? 'free' : targetPlan;
  if (!finalPlan) {
    logger.warn({ id, paypalPlanId: details.plan_id }, 'PayPal webhook: plan is not configured');
    return;
  }
  org.plan = finalPlan;
  org.subscriptionStatus = status;
  if (subscription.pendingPaypalTrial && details.billing_info?.next_billing_time) {
    org.trialEndsAt = new Date(details.billing_info.next_billing_time);
  }
  await org.save();

  const periodEnd = details.billing_info?.next_billing_time ? new Date(details.billing_info.next_billing_time) : null;
  await Subscription.updateOne(
    { organisationId: org._id },
    {
      $set: {
        paypalSubscriptionId: id,
        provider: 'paypal',
        pendingPaypalSubscriptionId: null,
        pendingPaypalPlan: null,
        pendingPaypalTrial: false,
        plan: finalPlan,
        status,
        simulated: false,
        cancelAtPeriodEnd: false,
        currentPeriodStart: details.start_time ? new Date(details.start_time) : new Date(),
        currentPeriodEnd: periodEnd,
      },
    }
  );

  if (previous !== finalPlan) {
    await audit({
      organisationId: org._id,
      action: canceled ? 'subscription.cancel' : (finalPlan === 'free' ? 'subscription.cancel' : 'subscription.upgrade'),
      resourceType: 'subscription',
      resourceId: org._id,
      metadata: { from: previous, to: finalPlan, source: 'paypal' },
    });
    await notify({
      userId: org.ownerId,
      organisationId: org._id,
      type: 'subscription',
      title: 'Subscription updated',
      message: `${org.name} is now on the ${finalPlan} plan.`,
    });
  }
}

async function recordPaypalPayment(resource, status, subscriptionIdFallback = null) {
  const paypalSubscriptionId = resource.billing_agreement_id || resource.subscription_id || subscriptionIdFallback;
  if (!paypalSubscriptionId) return;
  const subscription = await Subscription.findOne({
    $or: [{ paypalSubscriptionId }, { pendingPaypalSubscriptionId: paypalSubscriptionId }],
  });
  if (!subscription) return;
  const amount = resource.amount?.total || resource.amount?.value;
  const currency = (resource.amount?.currency || resource.amount?.currency_code || env.paypal.currency).toLowerCase();
  const multiplier = ZERO_DECIMAL_CURRENCIES.has(currency.toUpperCase()) ? 1 : 100;
  if (resource.id && amount !== undefined && amount !== null) {
    await Subscription.updateOne(
      { organisationId: subscription.organisationId },
      { $pull: { invoices: { invoiceId: `paypal_${resource.id}` } } }
    );
    await Subscription.updateOne(
      { organisationId: subscription.organisationId },
      {
        $push: {
          invoices: {
            invoiceId: `paypal_${resource.id}`,
            amount: Math.round(Number(amount) * multiplier),
            currency,
            status,
            description: `PayPal subscription payment ${resource.id}`,
            paidAt: resource.create_time ? new Date(resource.create_time) : new Date(),
          },
        },
      }
    );
  }
  if (status === 'failed') {
    const org = await Organisation.findById(subscription.organisationId);
    if (!org) return;
    org.subscriptionStatus = 'past_due';
    await org.save();
    await Subscription.updateOne({ organisationId: org._id }, { status: 'past_due' });
    await notify({ userId: org.ownerId, organisationId: org._id, type: 'subscription', title: 'Payment failed', message: 'We could not process your last payment. Please update your payment method.' });
    await audit({ organisationId: org._id, action: 'subscription.payment_failed', resourceType: 'subscription', resourceId: org._id });
  } else {
    await Subscription.updateOne(
      { organisationId: subscription.organisationId, status: 'trialing' },
      { $set: { status: 'active' } }
    );
    await Organisation.updateOne(
      { _id: subscription.organisationId, subscriptionStatus: 'trialing' },
      { $set: { subscriptionStatus: 'active' } }
    );
  }
}

async function verifyWebhook(headers, event) {
  if (!env.paypal.webhookId) throw new AppError('PayPal webhook is not configured', 503, 'BILLING_UNAVAILABLE');
  const requiredHeaders = [
    'paypal-auth-algo',
    'paypal-cert-url',
    'paypal-transmission-id',
    'paypal-transmission-sig',
    'paypal-transmission-time',
  ];
  if (requiredHeaders.some((name) => !headers[name])) {
    throw AppError.badRequest('Missing PayPal webhook signature headers', 'INVALID_SIGNATURE');
  }
  const result = await paypalRequest('/v1/notifications/verify-webhook-signature', {
    method: 'POST',
    body: {
      auth_algo: headers['paypal-auth-algo'],
      cert_url: headers['paypal-cert-url'],
      transmission_id: headers['paypal-transmission-id'],
      transmission_sig: headers['paypal-transmission-sig'],
      transmission_time: headers['paypal-transmission-time'],
      webhook_id: env.paypal.webhookId,
      webhook_event: event,
    },
  });
  if (result.verification_status !== 'SUCCESS') {
    throw AppError.badRequest('Invalid PayPal webhook signature', 'INVALID_SIGNATURE');
  }
}

export async function processPaypalWebhook(headers, event) {
  if (!event || typeof event.id !== 'string' || typeof event.event_type !== 'string') {
    throw AppError.badRequest('Invalid PayPal webhook event', 'INVALID_WEBHOOK');
  }
  await verifyWebhook(headers, event);
  const eventId = `paypal:${event.id}`;
  try {
    await BillingEvent.create({ stripeEventId: eventId, eventType: event.event_type });
  } catch (err) {
    if (err.code !== 11000) throw err;
    const existing = await BillingEvent.findOne({ stripeEventId: eventId });
    if (existing?.processingStatus === 'processed') return { duplicate: true };
  }

  try {
    if (event.event_type === 'BILLING.SUBSCRIPTION.PAYMENT.FAILED') {
      await recordPaypalPayment(event.resource || {}, 'failed', event.resource?.id);
    } else if (event.event_type.startsWith('BILLING.SUBSCRIPTION.')) {
      const id = event.resource?.id;
      if (id) await syncPaypalSubscription(await getPaypalSubscription(id));
    } else if (event.event_type === 'PAYMENT.SALE.COMPLETED') {
      await recordPaypalPayment(event.resource || {}, 'paid');
    } else if (event.event_type === 'PAYMENT.SALE.DENIED') {
      await recordPaypalPayment(event.resource || {}, 'failed');
    }
    await BillingEvent.updateOne({ stripeEventId: eventId }, { processingStatus: 'processed', processedAt: new Date() });
  } catch (err) {
    await BillingEvent.updateOne({ stripeEventId: eventId }, { processingStatus: 'failed' });
    logger.error({ err: err.message, type: event.event_type }, 'PayPal webhook processing failed');
    throw err;
  }
  return { duplicate: false };
}

export async function cancelPaypalSubscription(id) {
  await paypalRequest(`/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    requestId: crypto.randomUUID(),
    body: { reason: 'Subscription canceled by organisation owner' },
  });
}

export function paypalManagementUrl() {
  return env.paypal.environment === 'live'
    ? 'https://www.paypal.com/myaccount/autopay/'
    : 'https://www.sandbox.paypal.com/myaccount/autopay/';
}
