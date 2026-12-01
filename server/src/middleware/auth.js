import { User } from '../models/index.js';
import { verifyAccessToken } from '../services/tokenService.js';
import { AppError } from '../utils/AppError.js';
import { catchAsync } from '../utils/catchAsync.js';

/** JWT authentication: requires "Authorization: Bearer <accessToken>". */
export const authenticate = catchAsync(async (req, _res, next) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) throw AppError.unauthorized();
  const payload = verifyAccessToken(header.slice(7));
  const user = await User.findById(payload.sub);
  if (!user) throw AppError.unauthorized('User no longer exists', 'TOKEN_INVALID');
  if (!user.isActive) throw AppError.forbidden('This account has been suspended', 'ACCOUNT_SUSPENDED');
  req.user = user;
  next();
});

/** Platform administration requires the separate global "superadmin" role. */
export const requireSuperAdmin = (req, _res, next) =>
  req.user?.globalRole === 'superadmin' ? next() : next(AppError.forbidden('Super admin access required', 'SUPERADMIN_REQUIRED'));

export const requireVerifiedEmail = (req, _res, next) =>
  req.user?.isEmailVerified ? next() : next(AppError.forbidden('Please verify your email first', 'EMAIL_NOT_VERIFIED'));
