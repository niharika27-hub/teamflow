import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: [true, 'Full name is required'], trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String, required: true, unique: true, lowercase: true, trim: true,
      match: [/^\S+@\S+\.\S+$/, 'Invalid email address'],
    },
    passwordHash: { type: String, required: true, select: false },
    avatar: { type: String, default: null },
    globalRole: { type: String, enum: ['user', 'superadmin'], default: 'user' },
    isEmailVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    lastLogin: { type: Date, default: null },
  },
  { timestamps: true }
);

// Virtual property: first name only.
userSchema.virtual('firstName').get(function firstName() {
  return this.fullName.split(' ')[0];
});

// Static method: case-insensitive lookup by email.
userSchema.statics.findByEmail = function findByEmail(email) {
  return this.findOne({ email: String(email).toLowerCase().trim() });
};

// Never leak secrets in JSON output.
userSchema.set('toJSON', {
  virtuals: true,
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    delete ret.isTwoFactorEnabled;
    delete ret.encryptedTwoFactorSecret;
    delete ret.__v;
    delete ret.id;
    return ret;
  },
});

export const User = mongoose.model('User', userSchema);
