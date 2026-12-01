import { generateToken } from '../utils/crypto.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

export const CSRF_COOKIE = 'tf_csrf';
export const REFRESH_COOKIE = 'tf_refresh';

const cookieBase = () => ({ secure: env.isProd, sameSite: env.isProd ? 'strict' : 'lax', path: '/' });

/** Set the HttpOnly refresh cookie plus a readable CSRF cookie (double-submit pattern). */
export function setAuthCookies(res, rawRefresh) {
  res.cookie(REFRESH_COOKIE, rawRefresh, { ...cookieBase(), httpOnly: true, maxAge: env.refreshDays * 86400000, path: '/api/v1/auth' });
  res.cookie(CSRF_COOKIE, generateToken(16), { ...cookieBase(), httpOnly: false, maxAge: env.refreshDays * 86400000 });
}

export function clearAuthCookies(res) {
  res.clearCookie(REFRESH_COOKIE, { ...cookieBase(), httpOnly: true, path: '/api/v1/auth' });
  res.clearCookie(CSRF_COOKIE, { ...cookieBase(), httpOnly: false });
}

/** For endpoints authenticated by cookie: header X-CSRF-Token must match the CSRF cookie. */
export const requireCsrf = (req, _res, next) => {
  const cookie = req.cookies?.[CSRF_COOKIE];
  const header = req.get('x-csrf-token');
  if (!cookie || !header || cookie !== header) return next(AppError.forbidden('Invalid CSRF token', 'CSRF_INVALID'));
  return next();
};
