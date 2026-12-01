import mongoose from 'mongoose';

export const ORG_ROLES = ['owner', 'admin', 'member'];

const membershipSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ORG_ROLES, default: 'member' },
    invitedAt: { type: Date },
    acceptedAt: { type: Date, default: Date.now },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

// A user can only be a member of an organisation once.
membershipSchema.index({ organisationId: 1, userId: 1 }, { unique: true });
membershipSchema.index({ userId: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
