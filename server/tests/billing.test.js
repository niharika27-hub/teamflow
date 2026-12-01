import { jest } from '@jest/globals';
import Stripe from 'stripe';
import { api, auth, startDb, stopDb, resetDb, createUser, createOrg, addMember } from './helpers.js';
import { Organisation, Subscription, BillingEvent, Notification, AuditLog } from '../src/models/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const O = '/api/v1/organisations';
const stripe = new Stripe('sk_test_dummy');
const SECRET = 'whsec_test_secret';

function webhook(event, { secret = SECRET, id = `evt_${Math.random().toString(36).slice(2)}` } = {}) {
  const payload = JSON.stringify({ id, object: 'event', type: event.type, data: { object: event.object } });
  const signature = stripe.webhooks.generateTestHeaderString({ payload, secret });
  return { id, req: api().post('/api/v1/billing/webhook').set('Content-Type', 'application/json').set('Stripe-Signature', signature).send(payload) };
}

describe('plans', () => {
  it('lists the three configurable plans publicly', async () => {
    const res = await api().get('/api/v1/plans').expect(200);
    const plans = res.body.data.plans;
    expect(plans.map((p) => p.slug)).toEqual(['free', 'pro', 'business']);
    expect(plans.map((p) => p.price)).toEqual([0, 499, 999]);
    expect(plans[1].limits).toMatchObject({ members: 15, workspaces: 20, activeTasks: 500, apiRequests: 10000 });
  });
});

describe('billing simulator (development only)', () => {
  it('upgrades, records an invoice, notifies and audits; downgrade is blocked when usage does not fit', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    const checkout = await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'pro' }).expect(200);
    expect(checkout.body.data.simulated).toBe(true);

    const sub = await api().get(`${O}/${org.id}/subscription`).set(auth(owner.token)).expect(200);
    expect(sub.body.data).toMatchObject({ status: 'active', billingMode: 'simulator', simulated: true });
    expect(sub.body.data.plan.slug).toBe('pro');
    expect(sub.body.data.nextBillingDate).toBeTruthy();

    const inv = await api().get(`${O}/${org.id}/invoices`).set(auth(owner.token)).expect(200);
    expect(inv.body.data.invoices[0]).toMatchObject({ amount: 49900, status: 'paid' });
    expect(await AuditLog.countDocuments({ action: 'subscription.upgrade' })).toBe(1);
    expect(await Notification.countDocuments({ userId: owner.user._id, type: 'subscription' })).toBe(1);

    await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'pro' }).expect(409); // already on plan

    // 4 members cannot downgrade to free (limit 3)
    const members = await Promise.all([createUser(), createUser(), createUser()]);
    for (const m of members) await addMember(owner.token, org.id, m);
    const blocked = await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'free' }).expect(409);
    expect(blocked.body.code).toBe('DOWNGRADE_BLOCKED');
    await api().delete(`${O}/${org.id}/members/${members[0].user._id}`).set(auth(owner.token)).expect(200);
    await api().delete(`${O}/${org.id}/members/${members[1].user._id}`).set(auth(owner.token)).expect(200);
    await api().post(`${O}/${org.id}/billing/cancel`).set(auth(owner.token)).expect(200);
    expect((await Organisation.findById(org.id)).plan).toBe('free');
  });

  it('starts a configurable trial once per organisation', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'business', trial: true }).expect(200);
    const doc = await Organisation.findById(org.id);
    expect(doc.subscriptionStatus).toBe('trialing');
    expect(doc.trialEndsAt.getTime()).toBeGreaterThan(Date.now() + 13 * 86400000);

    // trial expires -> back to free
    await Organisation.updateOne({ _id: org.id }, { trialEndsAt: new Date(Date.now() - 1000) });
    const sub = await api().get(`${O}/${org.id}/subscription`).set(auth(owner.token)).expect(200);
    expect(sub.body.data.plan.slug).toBe('free');
    await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'pro', trial: true }).expect(409); // trial already used
  });

  it('is unavailable without Stripe when the simulator is off, and can never be on in production', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    process.env.BILLING_SIMULATION = 'false';
    const res = await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'pro' }).expect(503);
    expect(res.body.code).toBe('BILLING_UNAVAILABLE');

    process.env.BILLING_SIMULATION = 'true';
    process.env.NODE_ENV = 'production';
    const { env } = await import('../src/config/env.js');
    expect(env.billingSimulation).toBe(false);
    process.env.NODE_ENV = 'test';
  });

  it('validates the plan', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    const res = await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'platinum' }).expect(400);
    expect(res.body.code).toBe('INVALID_PLAN');
  });
});

describe('Stripe webhook', () => {
  const subObject = (orgId, extra = {}) => ({
    id: 'sub_123', object: 'subscription', customer: 'cus_123', status: 'active', metadata: { organisationId: String(orgId), plan: 'pro' },
    cancel_at_period_end: false, items: { data: [{ price: { id: 'price_pro' }, current_period_start: 1800000000, current_period_end: 1802592000 }] }, ...extra,
  });

  it('rejects missing or invalid signatures and does not touch data', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    await api().post('/api/v1/billing/webhook').set('Content-Type', 'application/json').send('{}').expect(400);
    const bad = webhook({ type: 'customer.subscription.updated', object: subObject(org.id) }, { secret: 'whsec_wrong' });
    const res = await bad.req.expect(400);
    expect(res.body.code).toBe('INVALID_SIGNATURE');
    expect((await Organisation.findById(org.id)).plan).toBe('free');
  });

  it('syncs subscription status from signed events', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    process.env.STRIPE_PRO_PRICE_ID = 'price_pro';
    await webhook({ type: 'customer.subscription.created', object: subObject(org.id) }).req.expect(200);
    let doc = await Organisation.findById(org.id);
    expect(doc).toMatchObject({ plan: 'pro', subscriptionStatus: 'active', stripeCustomerId: 'cus_123' });
    const sub = await Subscription.findOne({ organisationId: org.id });
    expect(sub.stripeSubscriptionId).toBe('sub_123');
    expect(sub.currentPeriodEnd.getTime()).toBe(1802592000 * 1000);

    await webhook({ type: 'customer.subscription.updated', object: subObject(org.id, { cancel_at_period_end: true }) }).req.expect(200);
    expect((await Subscription.findOne({ organisationId: org.id })).cancelAtPeriodEnd).toBe(true);

    await webhook({ type: 'customer.subscription.deleted', object: subObject(org.id, { status: 'canceled' }) }).req.expect(200);
    doc = await Organisation.findById(org.id);
    expect(doc).toMatchObject({ plan: 'free', subscriptionStatus: 'canceled' });
    delete process.env.STRIPE_PRO_PRICE_ID;
  });

  it('is idempotent: the same event id is processed once', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    process.env.STRIPE_PRO_PRICE_ID = 'price_pro';
    const inv = { id: 'in_1', object: 'invoice', customer: 'cus_123', amount_paid: 49900, currency: 'inr', created: 1800000000, metadata: { organisationId: String(org.id) } };
    const first = webhook({ type: 'invoice.paid', object: inv }, { id: 'evt_dup' });
    const r1 = await first.req.expect(200);
    expect(r1.body.duplicate).toBe(false);
    const r2 = await webhook({ type: 'invoice.paid', object: inv }, { id: 'evt_dup' }).req.expect(200);
    expect(r2.body.duplicate).toBe(true);
    expect(await BillingEvent.countDocuments({ stripeEventId: 'evt_dup' })).toBe(1);
    expect((await Subscription.findOne({ organisationId: org.id })).invoices).toHaveLength(1);
    delete process.env.STRIPE_PRO_PRICE_ID;
  });

  it('handles payment failure: past_due status, owner notified', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    await Organisation.updateOne({ _id: org.id }, { plan: 'pro', subscriptionStatus: 'active', stripeCustomerId: 'cus_9' });
    const inv = { id: 'in_fail', object: 'invoice', customer: 'cus_9', amount_due: 49900, currency: 'inr', created: 1800000000 };
    await webhook({ type: 'invoice.payment_failed', object: inv }).req.expect(200);
    expect((await Organisation.findById(org.id)).subscriptionStatus).toBe('past_due');
    expect(await Notification.countDocuments({ userId: owner.user._id, title: 'Payment failed' })).toBe(1);
  });

  it('ignores unrelated events but records them', async () => {
    const { id, req } = webhook({ type: 'customer.created', object: { id: 'cus_x' } });
    await req.expect(200);
    expect((await BillingEvent.findOne({ stripeEventId: id })).processingStatus).toBe('processed');
  });
});

describe('PayPal Sandbox subscriptions', () => {
  it('does not silently cancel a remote subscription when credentials are missing', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    await Organisation.updateOne({ _id: org.id }, { plan: 'pro', subscriptionStatus: 'active' });
    await Subscription.findOneAndUpdate(
      { organisationId: org.id },
      { $set: { provider: 'paypal', paypalSubscriptionId: 'I-SANDBOX-SUB-REMOTE', plan: 'pro', status: 'active' } },
      { upsert: true }
    );

    const response = await api().post(`${O}/${org.id}/billing/cancel`).set(auth(owner.token)).expect(503);
    expect(response.body.code).toBe('BILLING_UNAVAILABLE');
    expect((await Organisation.findById(org.id)).plan).toBe('pro');
  });

  it('creates a hosted subscription, verifies approval, and processes signed events idempotently', async () => {
    const owner = await createUser();
    const org = await createOrg(owner.token);
    const keys = [
      'BILLING_PROVIDER', 'PAYPAL_CLIENT_ID', 'PAYPAL_CLIENT_SECRET', 'PAYPAL_WEBHOOK_ID',
      'PAYPAL_ENV', 'PAYPAL_CURRENCY', 'PAYPAL_PRO_PRICE', 'PAYPAL_BUSINESS_PRICE',
    ];
    const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
    keys.forEach((key) => { delete process.env[key]; });
    process.env.BILLING_PROVIDER = 'paypal';
    process.env.PAYPAL_CLIENT_ID = 'sandbox-client';
    process.env.PAYPAL_CLIENT_SECRET = 'sandbox-secret';
    process.env.PAYPAL_WEBHOOK_ID = 'WH-TEST';
    process.env.PAYPAL_ENV = 'sandbox';
    process.env.PAYPAL_CURRENCY = 'USD';
    process.env.PAYPAL_PRO_PRICE = '5.99';
    process.env.PAYPAL_BUSINESS_PRICE = '11.99';

    const paypalSubscription = {
      id: 'I-SANDBOX-SUB-1',
      custom_id: String(org.id),
      plan_id: 'P-SANDBOX-PLAN-1',
      status: 'ACTIVE',
      start_time: '2026-01-01T00:00:00Z',
      billing_info: { next_billing_time: '2026-02-01T00:00:00Z' },
    };
    let verificationStatus = 'SUCCESS';
    const response = (data, status = 200) => ({
      ok: status >= 200 && status < 300,
      status,
      json: async () => data,
      text: async () => JSON.stringify(data),
    });
    const fetch = jest.spyOn(global, 'fetch').mockImplementation(async (url, options = {}) => {
      const path = String(url);
      if (path.endsWith('/v1/oauth2/token')) return response({ access_token: 'sandbox-access-token', expires_in: 3600 });
      if (path.endsWith('/v1/catalogs/products')) return response({ id: 'P-SANDBOX-PRODUCT-1' }, 201);
      if (path.endsWith('/v1/billing/plans')) return response({ id: 'P-SANDBOX-PLAN-1' }, 201);
      if (path.endsWith('/v1/billing/plans/P-SANDBOX-PLAN-1/activate')) return response({}, 204);
      if (path.endsWith('/v1/billing/subscriptions') && options.method === 'POST') {
        return response({
          id: paypalSubscription.id,
          links: [{ rel: 'approve', href: 'https://www.sandbox.paypal.com/checkoutnow?token=I-SANDBOX-SUB-1' }],
        }, 201);
      }
      if (path.endsWith(`/v1/billing/subscriptions/${paypalSubscription.id}`)) return response(paypalSubscription);
      if (path.endsWith('/v1/notifications/verify-webhook-signature')) return response({ verification_status: verificationStatus });
      throw new Error(`Unexpected PayPal test request: ${path}`);
    });

    try {
      const plans = await api().get('/api/v1/plans').expect(200);
      expect(plans.body.data.plans.find((plan) => plan.slug === 'pro')).toMatchObject({ price: 5.99, currency: 'USD' });

      const checkout = await api().post(`${O}/${org.id}/billing/checkout`).set(auth(owner.token)).send({ plan: 'pro' }).expect(200);
      expect(checkout.body.data.url).toBe('https://www.sandbox.paypal.com/checkoutnow?token=I-SANDBOX-SUB-1');
      expect(await Subscription.findOne({ organisationId: org.id })).toMatchObject({
        pendingPaypalSubscriptionId: paypalSubscription.id,
        pendingPaypalPlan: 'pro',
      });

      await api().post(`${O}/${org.id}/billing/paypal/complete`).set(auth(owner.token)).send({ subscriptionId: paypalSubscription.id }).expect(200);
      expect(await Organisation.findById(org.id)).toMatchObject({ plan: 'pro', subscriptionStatus: 'active' });
      expect((await Subscription.findOne({ organisationId: org.id })).paypalSubscriptionId).toBe(paypalSubscription.id);
      const current = await api().get(`${O}/${org.id}/subscription`).set(auth(owner.token)).expect(200);
      expect(current.body.data).toMatchObject({
        billingMode: 'paypal',
        plan: { slug: 'pro', price: 5.99, currency: 'USD' },
      });

      const event = { id: 'WH-EVENT-1', event_type: 'BILLING.SUBSCRIPTION.ACTIVATED', resource: { id: paypalSubscription.id } };
      const webhook = (payload = event) => api().post('/api/v1/billing/paypal/webhook')
        .set('Content-Type', 'application/json')
        .set('paypal-auth-algo', 'SHA256withRSA')
        .set('paypal-cert-url', 'https://api-m.sandbox.paypal.com/cert')
        .set('paypal-transmission-id', 'transmission-1')
        .set('paypal-transmission-sig', 'signature')
        .set('paypal-transmission-time', '2026-01-01T00:00:00Z')
        .send(payload);
      verificationStatus = 'FAILURE';
      const invalid = await webhook({ ...event, id: 'WH-EVENT-INVALID' }).expect(400);
      expect(invalid.body.code).toBe('INVALID_SIGNATURE');
      verificationStatus = 'SUCCESS';
      await webhook().expect(200, { received: true, duplicate: false });
      await webhook().expect(200, { received: true, duplicate: true });
      expect(await BillingEvent.countDocuments({ stripeEventId: 'paypal:WH-EVENT-1' })).toBe(1);
      await webhook({
        id: 'WH-PAYMENT-FAILED',
        event_type: 'BILLING.SUBSCRIPTION.PAYMENT.FAILED',
        resource: { id: paypalSubscription.id },
      }).expect(200, { received: true, duplicate: false });
      expect((await Organisation.findById(org.id)).subscriptionStatus).toBe('past_due');
      expect(fetch).toHaveBeenCalled();
    } finally {
      fetch.mockRestore();
      keys.forEach((key) => {
        if (previous[key] === undefined) delete process.env[key];
        else process.env[key] = previous[key];
      });
    }
  });
});
