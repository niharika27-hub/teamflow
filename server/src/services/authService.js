import bcrypt from 'bcryptjs';
import { User, AuthToken, Session } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { sendVerificationEmail, sendPasswordResetEmail, sendLoginOtpEmail } from './emailService.js';
import { audit } from './auditService.js';
import * as tokens from './tokenService.js';

const rounds = () => Number(process.env.BCRYPT_ROUNDS) || 12;
export const hashPassword = (pw) => bcrypt.hash(pw, rounds());

// Used so unknown emails take as long as known ones (avoids user enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 4);

export async function register({ fullName, email, password }) {
  if (await User.findByEmail(email)) throw AppError.conflict('An account with this email already exists', 'EMAIL_TAKEN');
  const user = await User.create({ fullName, email, passwordHash: await hashPassword(password) });
  const token = await AuthToken.issue(user._id, 'verify_email', 24 * 60);
  await sendVerificationEmail(user, token);
  await audit({ actorId: user._id, action: 'user.register', resourceType: 'user', resourceId: user._id });
  return user;
}

export async function verifyEmail(rawToken) {
  const t = await AuthToken.consume(rawToken, 'verify_email');
  if (!t) throw AppError.badRequest('Verification link is invalid or has expired', 'TOKEN_INVALID');
  return User.findByIdAndUpdate(t.userId, { isEmailVerified: true }, { returnDocument: 'after' });
}

export async function resendVerification(email) {
  const user = await User.findByEmail(email);
  if (user && !user.isEmailVerified) {
    const token = await AuthToken.issue(user._id, 'verify_email', 24 * 60);
    await sendVerificationEmail(user, token);
  }
}

export async function login({ email, password }, userAgent) {
  const user = await User.findByEmail(email).select('+passwordHash');
  const valid = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
  if (!user || !valid) throw AppError.unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
  if (!user.isActive) throw AppError.forbidden('This account has been suspended', 'ACCOUNT_SUSPENDED');
  if (!user.isEmailVerified) throw AppError.forbidden('Please verify your email before logging in', 'EMAIL_NOT_VERIFIED');
  return completeLogin(user, userAgent);
}

export async function requestLoginOtp(email) {
  const user = await User.findByEmail(email);
  if (!user || !user.isActive || !user.isEmailVerified) return;
  const code = await AuthToken.issueCode(user._id, 'login_otp', 10);
  await sendLoginOtpEmail(user, code);
}

export async function loginWithOtp({ email, code }, userAgent) {
  const user = await User.findByEmail(email);
  if (!user || !user.isActive || !user.isEmailVerified) {
    throw AppError.unauthorized('Invalid or expired sign-in code', 'OTP_INVALID');
  }
  const token = await AuthToken.consumeLoginCode(user._id, code);
  if (!token) throw AppError.unauthorized('Invalid or expired sign-in code', 'OTP_INVALID');
  return completeLogin(user, userAgent);
}

async function completeLogin(user, userAgent) {
  user.lastLogin = new Date();
  await user.save();
  const { raw } = await tokens.createSession(user, userAgent);
  await audit({ actorId: user._id, action: 'user.login', resourceType: 'user', resourceId: user._id });
  return { user, accessToken: tokens.signAccessToken(user), refreshToken: raw };
}

export async function refresh(rawRefresh, userAgent) {
  const old = await tokens.rotateSession(rawRefresh);
  const user = await User.findById(old.userId);
  if (!user || !user.isActive) throw AppError.unauthorized('Account unavailable', 'ACCOUNT_SUSPENDED');
  const { raw } = await tokens.createSession(user, userAgent);
  return { user, accessToken: tokens.signAccessToken(user), refreshToken: raw };
}

export async function forgotPassword(email) {
  const user = await User.findByEmail(email);
  if (user && user.isActive) {
    const token = await AuthToken.issue(user._id, 'reset_password', 60);
    await sendPasswordResetEmail(user, token);
  }
  // The caller always returns the same response so emails cannot be enumerated.
}

export async function resetPassword({ token, password }) {
  const t = await AuthToken.consume(token, 'reset_password');
  if (!t) throw AppError.badRequest('Reset link is invalid or has expired', 'TOKEN_INVALID');
  await User.updateOne({ _id: t.userId }, { passwordHash: await hashPassword(password) });
  await tokens.revokeAllSessions(t.userId);
  await audit({ actorId: t.userId, action: 'user.password_reset', resourceType: 'user', resourceId: t.userId });
}

export async function changePassword(userId, { currentPassword, newPassword }, keepRawRefresh) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw AppError.badRequest('Current password is incorrect', 'INVALID_CURRENT_PASSWORD');
  }
  user.passwordHash = await hashPassword(newPassword);
  await user.save();
  await tokens.revokeAllSessions(userId);
  // Keep the caller logged in by issuing a new session.
  const { raw } = await tokens.createSession(user, '');
  await audit({ actorId: userId, action: 'user.password_changed', resourceType: 'user', resourceId: userId });
  return { refreshToken: raw, accessToken: tokens.signAccessToken(user), keepRawRefresh };
}

export const listSessions = (userId) =>
  Session.find({ userId, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).select('userAgent createdAt expiresAt').lean();

export async function revokeSession(userId, id) {
  const res = await Session.updateOne({ _id: id, userId, revokedAt: null }, { revokedAt: new Date() });
  if (!res.matchedCount) throw AppError.notFound('Session not found');
}
