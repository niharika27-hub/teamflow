import * as auth from '../services/authService.js';
import { revokeSessionByToken } from '../services/tokenService.js';
import { User } from '../models/index.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok, created } from '../utils/response.js';
import { AppError } from '../utils/AppError.js';
import { setAuthCookies, clearAuthCookies, REFRESH_COOKIE } from '../middleware/csrf.js';
import { avatarUpload, runUpload, verifyUploadedFile, removeStoredFile } from '../middleware/upload.js';

const ua = (req) => req.get('user-agent') || '';

function sendSession(res, { user, accessToken, refreshToken }, message = 'Logged in successfully') {
  setAuthCookies(res, refreshToken);
  return ok(res, { user, accessToken }, message);
}

export const register = catchAsync(async (req, res) => {
  await auth.register(req.body);
  created(res, {}, 'Account created. Please check your email to verify your account.');
});

export const verifyEmail = catchAsync(async (req, res) => {
  await auth.verifyEmail(req.body.token);
  ok(res, {}, 'Email verified successfully');
});

export const resendVerification = catchAsync(async (req, res) => {
  await auth.resendVerification(req.body.email);
  ok(res, {}, 'If the account exists and is unverified, a new email has been sent');
});

export const login = catchAsync(async (req, res) => {
  const result = await auth.login(req.body, ua(req));
  return sendSession(res, result);
});

export const requestLoginOtp = catchAsync(async (req, res) => {
  await auth.requestLoginOtp(req.body.email);
  ok(res, {}, 'If an active, verified account exists for that email, a sign-in code has been sent');
});

export const verifyLoginOtp = catchAsync(async (req, res) => {
  const result = await auth.loginWithOtp(req.body, ua(req));
  sendSession(res, result, 'Logged in successfully');
});

export const refresh = catchAsync(async (req, res) => {
  const result = await auth.refresh(req.cookies?.[REFRESH_COOKIE], ua(req));
  sendSession(res, result, 'Session refreshed');
});

export const logout = catchAsync(async (req, res) => {
  await revokeSessionByToken(req.cookies?.[REFRESH_COOKIE]);
  clearAuthCookies(res);
  ok(res, {}, 'Logged out');
});

export const forgotPassword = catchAsync(async (req, res) => {
  await auth.forgotPassword(req.body.email);
  ok(res, {}, 'If an account exists for that email, a reset link has been sent');
});

export const resetPassword = catchAsync(async (req, res) => {
  await auth.resetPassword(req.body);
  ok(res, {}, 'Password reset successfully. You can now log in.');
});

export const me = catchAsync(async (req, res) => ok(res, { user: req.user }));

export const updateProfile = catchAsync(async (req, res) => {
  if (req.body.fullName) req.user.fullName = req.body.fullName;
  await req.user.save();
  ok(res, { user: req.user }, 'Profile updated');
});

export const uploadAvatar = catchAsync(async (req, res) => {
  await runUpload(avatarUpload, req, res);
  if (!req.file) throw AppError.badRequest('No file uploaded', 'NO_FILE');
  await verifyUploadedFile(req.file);
  const old = req.user.avatar;
  req.user.avatar = req.file.filename;
  await req.user.save();
  await removeStoredFile('avatars', old); // delete the replaced file
  ok(res, { user: req.user }, 'Profile picture updated');
});

export const changePassword = catchAsync(async (req, res) => {
  const result = await auth.changePassword(req.user._id, req.body);
  setAuthCookies(res, result.refreshToken);
  ok(res, { accessToken: result.accessToken }, 'Password changed. Other sessions were signed out.');
});

export const sessions = catchAsync(async (req, res) => ok(res, { sessions: await auth.listSessions(req.user._id) }));

export const revokeSession = catchAsync(async (req, res) => {
  await auth.revokeSession(req.user._id, req.params.id);
  ok(res, {}, 'Session revoked');
});

export const ensureUser = (id) => User.findById(id);
