import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Session } from '../models/index.js';
import { generateToken, hashToken } from '../utils/crypto.js';
import { AppError } from '../utils/AppError.js';

export const signAccessToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.globalRole }, env.accessSecret, { expiresIn: env.accessExpiry });

export function verifyAccessToken(token) {
  try {
    return jwt.verify(token, env.accessSecret);
  } catch {
    throw AppError.unauthorized('Invalid or expired token', 'TOKEN_INVALID');
  }
}

/** Create a server-side session and return the raw refresh token (sent as HttpOnly cookie). */
export async function createSession(user, userAgent = '') {
  const raw = generateToken(48);
  const session = await Session.create({
    userId: user._id,
    refreshTokenHash: hashToken(raw),
    userAgent: userAgent.slice(0, 200),
    expiresAt: new Date(Date.now() + env.refreshDays * 86400000),
  });
  return { raw, session };
}

/**
 * Refresh-token rotation: the old session is revoked and a new one is issued.
 * Re-using an already-revoked token is treated as theft and revokes every session of that user.
 */
export async function rotateSession(rawToken) {
  if (!rawToken) throw AppError.unauthorized('No refresh token', 'NO_REFRESH_TOKEN');
  const hash = hashToken(rawToken);
  const current = await Session.findOneAndUpdate(
    { refreshTokenHash: hash, revokedAt: null, expiresAt: { $gt: new Date() } },
    { $set: { revokedAt: new Date() } },
    { returnDocument: 'after' }
  );
  if (!current) {
    const reused = await Session.findOne({ refreshTokenHash: hash });
    if (reused) await Session.updateMany({ userId: reused.userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
    throw AppError.unauthorized('Session expired, please log in again', 'SESSION_EXPIRED');
  }
  return current;
}

export const revokeSessionByToken = (rawToken) =>
  rawToken ? Session.updateOne({ refreshTokenHash: hashToken(rawToken), revokedAt: null }, { $set: { revokedAt: new Date() } }) : null;

export const revokeAllSessions = (userId) =>
  Session.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
