import mongoose from 'mongoose';

// Default demonstration values. They are copied into the DB so admins can change them.
export const DEFAULT_PLANS = [
  {
    name: 'Free', slug: 'free', price: 0, currency: 'INR', stripePriceId: null,
    limits: { members: 3, workspaces: 2, activeTasks: 50, apiRequests: 1000, storageMb: 50 },
    features: { analytics: 'basic', auditLogs: false, dataExport: false },
  },
  {
    name: 'Pro', slug: 'pro', price: 499, currency: 'INR', stripePriceId: null,
    limits: { members: 15, workspaces: 20, activeTasks: 500, apiRequests: 10000, storageMb: 1024 },
    features: { analytics: 'advanced', auditLogs: true, dataExport: true },
  },
  {
    name: 'Business', slug: 'business', price: 999, currency: 'INR', stripePriceId: null,
    limits: { members: 50, workspaces: 100, activeTasks: 5000, apiRequests: 100000, storageMb: 10240 },
    features: { analytics: 'advanced', auditLogs: true, dataExport: true },
  },
];

const planSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    slug: { type: String, required: true, unique: true, enum: ['free', 'pro', 'business'] },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    limits: {
      members: { type: Number, required: true },
      workspaces: { type: Number, required: true },
      activeTasks: { type: Number, required: true },
      apiRequests: { type: Number, required: true },
      storageMb: { type: Number, required: true },
    },
    features: {
      analytics: { type: String, enum: ['basic', 'advanced'], default: 'basic' },
      auditLogs: { type: Boolean, default: false },
      dataExport: { type: Boolean, default: false },
    },
    stripePriceId: { type: String, default: null },
    paypalProductId: { type: String, default: null },
    paypalPlanId: { type: String, default: null },
    paypalTrialPlanId: { type: String, default: null },
    paypalCurrency: { type: String, default: null },
    paypalPrice: { type: String, default: null },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// Static: make sure the three default plans exist.
planSchema.statics.ensureDefaults = async function ensureDefaults() {
  for (const p of DEFAULT_PLANS) {
     
    await this.updateOne({ slug: p.slug }, { $setOnInsert: p }, { upsert: true });
  }
};

export const Plan = mongoose.model('Plan', planSchema);
