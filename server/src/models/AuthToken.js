import mongoose from 'mongoose';
import { randomInt, timingSafeEqual } from 'crypto';
import { generateToken, hashLoginCode, hashToken } from '../utils/crypto.js';

const MAX_CODE_ATTEMPTS = 5;

// Single-use, expiring tokens for email verification and password reset.
const authTokenSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  tokenHash: { type: String, required: true, unique: true },
  purpose: { type: String, enum: ['verify_email', 'reset_password', 'login_otp'], required: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  attempts: { type: Number, default: 0 },
});

authTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // TTL

/** Create a token; returns the raw value (emailed to the user). Older unused tokens are invalidated. */
authTokenSchema.statics.issue = async function issue(userId, purpose, ttlMinutes) {
  await this.deleteMany({ userId, purpose, usedAt: null });
  const raw = generateToken();
  await this.create({ userId, purpose, tokenHash: hashToken(raw), expiresAt: new Date(Date.now() + ttlMinutes * 60000) });
  return raw;
};

authTokenSchema.statics.issueCode = async function issueCode(userId, purpose, ttlMinutes) {
  await this.deleteMany({ userId, purpose, usedAt: null });
  const code = String(randomInt(0, 1000000)).padStart(6, '0');
  await this.create({ userId, purpose, tokenHash: hashLoginCode(code), expiresAt: new Date(Date.now() + ttlMinutes * 60000) });
  return code;
};

/** Atomically consume a token (single use). Returns the token doc or null. */
authTokenSchema.statics.consume = function consume(raw, purpose) {
  return this.findOneAndUpdate(
    { tokenHash: hashToken(raw), purpose, usedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { usedAt: new Date() } },
    { returnDocument: 'after' }
  );
};

authTokenSchema.statics.consumeLoginCode = async function consumeLoginCode(userId, code) {
  const now = new Date();
  const token = await this.findOne({
    userId, purpose: 'login_otp', usedAt: null, expiresAt: { $gt: now },
  }).select('tokenHash attempts');
  if (!token) return null;

  const codeHash = hashLoginCode(code);
  const storedHash = Buffer.from(token.tokenHash, 'hex');
  const suppliedHash = Buffer.from(codeHash, 'hex');
  if (storedHash.length !== suppliedHash.length || !timingSafeEqual(storedHash, suppliedHash)) {
    const update = { $inc: { attempts: 1 } };
    if (token.attempts + 1 >= MAX_CODE_ATTEMPTS) update.$set = { usedAt: now };
    await this.updateOne({ _id: token._id, attempts: token.attempts, usedAt: null }, update);
    return null;
  }

  return this.findOneAndUpdate({
    _id: token._id, tokenHash: codeHash, attempts: { $lt: MAX_CODE_ATTEMPTS }, usedAt: null, expiresAt: { $gt: now },
  }, { $set: { usedAt: now } }, { returnDocument: 'after' });
};

export const AuthToken = mongoose.model('AuthToken', authTokenSchema);
