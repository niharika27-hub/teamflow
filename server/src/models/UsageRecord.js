import mongoose from 'mongoose';

// One document per organisation + metric + month. Updated atomically with $inc.
const usageRecordSchema = new mongoose.Schema({
  organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
  metric: { type: String, required: true, enum: ['api_requests', 'storage_bytes'] },
  quantity: { type: Number, default: 0, min: 0 },
  periodStart: { type: Date, required: true },
  periodEnd: { type: Date, required: true },
});

usageRecordSchema.index({ organisationId: 1, metric: 1, periodStart: 1 }, { unique: true });

export const currentPeriod = (now = new Date()) => ({
  periodStart: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
  periodEnd: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
});

/**
 * Atomically add to a metric, but only if the limit is not exceeded.
 * Returns the updated record, or null when the limit would be exceeded.
 * The limit check and the increment happen in a single findOneAndUpdate, so concurrent requests cannot bypass the limit.
 */
usageRecordSchema.statics.incrementWithinLimit = async function incrementWithinLimit(organisationId, metric, amount, limit) {
  if (limit < amount) return null;
  const period = currentPeriod();
  const filter = { organisationId, metric, periodStart: period.periodStart, quantity: { $lte: limit - amount } };
  const update = { $inc: { quantity: amount }, $setOnInsert: { periodEnd: period.periodEnd } };
  // One round trip: update when the limit allows it, otherwise (no document matches the filter) the upsert tries to
  // insert, which hits the unique index. A duplicate-key error therefore means either "limit reached" or "another
  // request just created this month's document", so we retry once before deciding.
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
       
      return await this.findOneAndUpdate(filter, update, { upsert: true, returnDocument: 'after' });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }
  return null;
};

usageRecordSchema.statics.getQuantity = async function getQuantity(organisationId, metric) {
  const { periodStart } = currentPeriod();
  const rec = await this.findOne({ organisationId, metric, periodStart }).lean();
  return rec ? rec.quantity : 0;
};

export const UsageRecord = mongoose.model('UsageRecord', usageRecordSchema);
