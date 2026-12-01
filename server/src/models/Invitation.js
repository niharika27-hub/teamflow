import mongoose from 'mongoose';

const invitationSchema = new mongoose.Schema(
  {
    organisationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organisation', required: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ['admin', 'member'], default: 'member' },
    tokenHash: { type: String, required: true, select: false },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['pending', 'accepted', 'expired', 'revoked', 'rejected'], default: 'pending' },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

invitationSchema.index({ organisationId: 1, email: 1, status: 1 });
invitationSchema.index({ tokenHash: 1 });

// Virtual: an invitation past its expiry date counts as expired even if still "pending" in DB.
invitationSchema.virtual('effectiveStatus').get(function effectiveStatus() {
  return this.status === 'pending' && this.expiresAt < new Date() ? 'expired' : this.status;
});

invitationSchema.set('toJSON', { virtuals: true, transform: (_d, r) => { delete r.tokenHash; delete r.id; delete r.__v; return r; } });

export const Invitation = mongoose.model('Invitation', invitationSchema);
