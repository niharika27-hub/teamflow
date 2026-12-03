import mongoose from 'mongoose';

export const DEFAULT_FLAGS = [
  { key: 'advanced_analytics', description: 'Advanced usage analytics', enabled: true, enabledForPlans: ['pro', 'business'], rolloutPercentage: 100 },
  { key: 'data_export', description: 'CSV data export', enabled: true, enabledForPlans: ['pro', 'business'], rolloutPercentage: 100 },
  { key: 'audit_logs', description: 'Organisation audit logs', enabled: true, enabledForPlans: ['free', 'pro', 'business'], rolloutPercentage: 100 },
  { key: 'file_attachments', description: 'Task file attachments', enabled: true, enabledForPlans: ['free', 'pro', 'business'], rolloutPercentage: 100 },
  { key: 'experimental', description: 'Experimental features', enabled: false, enabledForPlans: ['business'], rolloutPercentage: 0 },
];

const featureFlagSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true, lowercase: true, match: /^[a-z0-9_]+$/ },
    description: { type: String, default: '' },
    enabled: { type: Boolean, default: false },
    enabledForPlans: [{ type: String, enum: ['free', 'pro', 'business'] }],
    rolloutPercentage: { type: Number, default: 100, min: 0, max: 100 },
  },
  { timestamps: true }
);

featureFlagSchema.statics.ensureDefaults = async function ensureDefaults() {
  for (const f of DEFAULT_FLAGS) {
     
    await this.updateOne({ key: f.key }, { $setOnInsert: f }, { upsert: true });
  }
};

export const FeatureFlag = mongoose.model('FeatureFlag', featureFlagSchema);
