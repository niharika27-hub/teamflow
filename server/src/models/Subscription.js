import mongoose from 'mongoose';

const subscriptionSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true, unique: true },
    stripeSubscriptionId: { type: String, default: null },
    stripePriceId: { type: String, default: null },
    paypalSubscriptionId: { type: String, default: null },
    pendingPaypalSubscriptionId: { type: String, default: null },
    pendingPaypalPlan: { type: String, default: null },
    pendingPaypalTrial: { type: Boolean, default: false },
    provider: { type: String, enum: ['stripe', 'paypal', 'simulator'], default: null },
    plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
    status: { type: String, enum: ['none', 'trialing', 'active', 'past_due', 'canceled'], default: 'none' },
    currentPeriodStart: { type: Date, default: null },
    currentPeriodEnd: { type: Date, default: null },
    cancelAtPeriodEnd: { type: Boolean, default: false },
    simulated: { type: Boolean, default: false },
    // Billing history: invoice-like records (from Stripe webhooks or the dev simulator).
    invoices: [
      {
        invoiceId: String,
        amount: Number,
        currency: { type: String, default: 'inr' },
        status: String,
        description: String,
        hostedUrl: String,
        paidAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

subscriptionSchema.index({ stripeSubscriptionId: 1 }, { sparse: true });
subscriptionSchema.index({ paypalSubscriptionId: 1 }, { sparse: true });
subscriptionSchema.index({ pendingPaypalSubscriptionId: 1 }, { sparse: true });

export const Subscription = mongoose.model('Subscription', subscriptionSchema);
