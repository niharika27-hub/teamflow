import { body } from 'express-validator';
import { emailRule, passwordRule } from './common.js';

export const registerRules = [
  body('fullName').isString().trim().isLength({ min: 2, max: 80 }).withMessage('Full name must be 2-80 characters'),
  emailRule(),
  passwordRule(),
  body('confirmPassword').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match'),
];

export const loginRules = [emailRule(), body('password').isString().notEmpty().withMessage('Password is required')];
export const loginOtpRules = [emailRule(), body('code').isString().matches(/^\d{6}$/).withMessage('Enter the 6-digit sign-in code')];

export const tokenRule = [body('token').isString().isLength({ min: 10, max: 200 }).withMessage('Token is required')];

export const forgotRules = [emailRule()];

export const resetRules = [
  body('token').isString().isLength({ min: 10, max: 200 }).withMessage('Token is required'),
  passwordRule('password'),
  body('confirmPassword').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match'),
];

export const changePasswordRules = [
  body('currentPassword').isString().notEmpty().withMessage('Current password is required'),
  passwordRule('newPassword'),
];

export const profileRules = [body('fullName').optional().isString().trim().isLength({ min: 2, max: 80 })];

