import { Router } from 'express';
import * as c from '../controllers/authController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { authLimiter, sensitiveLimiter } from '../middleware/rateLimit.js';
import { requireCsrf } from '../middleware/csrf.js';
import { idParam } from '../validators/common.js';
import * as v from '../validators/authValidators.js';

const r = Router();

r.post('/register', authLimiter, v.registerRules, validate, c.register);
r.post('/login', authLimiter, v.loginRules, validate, c.login);
r.post('/login/otp/request', sensitiveLimiter, v.forgotRules, validate, c.requestLoginOtp);
r.post('/login/otp/verify', sensitiveLimiter, v.loginOtpRules, validate, c.verifyLoginOtp);
// Cookie-authenticated endpoints are protected with CSRF double-submit.
r.post('/logout', requireCsrf, c.logout);
r.post('/refresh', authLimiter, requireCsrf, c.refresh);
r.post('/verify-email', authLimiter, v.tokenRule, validate, c.verifyEmail);
r.post('/resend-verification', sensitiveLimiter, v.forgotRules, validate, c.resendVerification);
r.post('/forgot-password', sensitiveLimiter, v.forgotRules, validate, c.forgotPassword);
r.post('/reset-password', authLimiter, v.resetRules, validate, c.resetPassword);

r.get('/me', authenticate, c.me);
r.patch('/profile', authenticate, v.profileRules, validate, c.updateProfile);
r.post('/avatar', authenticate, c.uploadAvatar);
r.patch('/change-password', authenticate, authLimiter, v.changePasswordRules, validate, c.changePassword);

r.get('/sessions', authenticate, c.sessions);
r.delete('/sessions/:id', authenticate, idParam(), validate, c.revokeSession);

export default r;
