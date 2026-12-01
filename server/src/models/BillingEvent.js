import mongoose from 'mongoose';

// One document per processed Stripe or PayPal event: unique id => idempotent handling.
const billingEventSchema = new mongoose.Schema({
  stripeEventId: { type: String, required: true, unique: true },
  eventType: { type: String, required: true },
  processingStatus: { type: String, enum: ['processing', 'processed', 'failed'], default: 'processing' },
  processedAt: { type: Date, default: null },
});

export const BillingEvent = mongoose.model('BillingEvent', billingEventSchema);
