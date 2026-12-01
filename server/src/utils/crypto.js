import crypto from 'crypto';
import { env } from '../config/env.js';

// Random token + its SHA-256 hash (only the hash is stored in the database).
export const generateToken = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
export const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');
export const hashLoginCode = (code) => crypto.createHmac('sha256', env.accessSecret).update(code).digest('hex');

// Deterministic 0-99 bucket so an organisation always lands in the same rollout group.
export const rolloutBucket = (orgId, flagKey) =>
  parseInt(crypto.createHash('sha256').update(`${orgId}:${flagKey}`).digest('hex').slice(0, 8), 16) % 100;
