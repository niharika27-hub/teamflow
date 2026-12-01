import mongoose from 'mongoose';
import { slugify } from '../utils/slug.js';

const organisationSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, 'Organisation name is required'], trim: true, minlength: 2, maxlength: 80 },
    slug: { type: String, unique: true, lowercase: true, trim: true },
    description: { type: String, default: '', maxlength: 500 },
    logo: { type: String, default: null },
    ownerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: String, enum: ['free', 'pro', 'business'], default: 'free' },
    stripeCustomerId: { type: String, default: null },
    subscriptionStatus: {
      type: String,
      enum: ['none', 'trialing', 'active', 'past_due', 'canceled'],
      default: 'none',
    },
    trialEndsAt: { type: Date, default: null },
    storageBytes: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true }
);

// Middleware: generate a unique slug before first save.
organisationSchema.pre('validate', async function genSlug() {
  if (this.slug) return;
  const base = slugify(this.name);
  let candidate = base;
  let n = 1;
   
  while (await mongoose.model('Organisation').exists({ slug: candidate })) {
    n += 1;
    candidate = `${base}-${n}`;
  }
  this.slug = candidate;
});

export const Organisation = mongoose.model('Organisation', organisationSchema);
