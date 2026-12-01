import { Readable } from 'stream';
import * as billing from '../services/billingService.js';
import { getUsage, monthlyUsageReport } from '../services/usageService.js';
import { listPlans } from '../services/planService.js';
import { Task } from '../models/index.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok } from '../utils/response.js';
import { AppError } from '../utils/AppError.js';
import { env } from '../config/env.js';

export const plans = catchAsync(async (_req, res) => {
  const plans = await listPlans();
  if (billing.getBillingProvider() === 'paypal') {
    for (const plan of plans) {
      if (plan.slug !== 'free') plan.price = Number(env.paypal.prices[plan.slug]);
      plan.currency = env.paypal.currency.toUpperCase();
    }
  }
  ok(res, { plans });
});

export const getSubscription = catchAsync(async (req, res) => ok(res, await billing.getSubscription(req.org)));

export const getInvoices = catchAsync(async (req, res) => ok(res, { invoices: await billing.getInvoices(req.org) }));

export const checkout = catchAsync(async (req, res) => {
  const { plan, trial } = req.body || {};
  ok(res, await billing.startCheckout(req.org, req.user, { plan, trial: trial === true }));
});

export const completePaypalCheckout = catchAsync(async (req, res) => {
  ok(res, await billing.finishPaypalCheckout(req.org, req.body.subscriptionId));
});

export const portal = catchAsync(async (req, res) => ok(res, await billing.openPortal(req.org)));

export const cancel = catchAsync(async (req, res) => ok(res, await billing.cancelSubscription(req.org, req.user), 'Subscription updated'));

export const getUsage_ = catchAsync(async (req, res) => {
  const [usage, history] = await Promise.all([getUsage(req.org), monthlyUsageReport(req.org._id)]);
  ok(res, { usage, history });
});
export { getUsage_ as getUsage };

// CSV export using streams: rows are generated lazily and piped to the response.
const csvCell = (v) => {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@]/.test(s)) s = `'${s}`; // neutralise spreadsheet formula injection
  return `"${s.replace(/"/g, '""')}"`;
};

export const exportUsage = catchAsync(async (req, res) => {
  const history = await monthlyUsageReport(req.org._id, 12);
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="usage.csv"');
  Readable.from((function* rows() {
    yield 'month,metric,total\n';
    for (const h of history) yield `${[h.month, h.metric, h.total].map(csvCell).join(',')}\n`;
  }())).pipe(res);
});

export const exportTasks = catchAsync(async (req, res) => {
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="tasks.csv"');
  const cursor = Task.find({ organisationId: req.org._id }).select('title status priority dueDate createdAt').lean().cursor();
  Readable.from((async function* rows() {
    yield 'title,status,priority,dueDate,createdAt\n';
    for await (const t of cursor) {
      yield `${[t.title, t.status, t.priority, t.dueDate?.toISOString(), t.createdAt.toISOString()].map(csvCell).join(',')}\n`;
    }
  }())).pipe(res);
});

// Stripe webhook: body arrives as a raw Buffer (express.raw is mounted before express.json).
export const webhook = catchAsync(async (req, res) => {
  const signature = req.get('stripe-signature');
  if (!signature) throw AppError.badRequest('Missing signature', 'INVALID_SIGNATURE');
  const result = await billing.processWebhook(req.body, signature);
  res.status(200).json({ received: true, duplicate: result.duplicate });
});

export const paypalWebhook = catchAsync(async (req, res) => {
  const result = await billing.processPaypalWebhook(req.headers, req.body);
  res.status(200).json({ received: true, duplicate: result.duplicate });
});
