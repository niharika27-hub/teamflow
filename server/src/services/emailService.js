import nodemailer from 'nodemailer';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';

// In development/test, optional email delivery is captured so flows can be tested without SMTP.
export const outbox = [];

let transporter = null;
const unavailableError = () =>
  new AppError('Email delivery is temporarily unavailable. Please try again later.', 503, 'EMAIL_DELIVERY_FAILED');

function getTransporter() {
  const { host, port, user, pass } = env.smtp;
  if (!host || env.isTest) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({ host, port, secure: port === 465, auth: user ? { user, pass } : undefined });
  }
  return transporter;
}

// Checks the SMTP login once at startup so a wrong host/user/password is reported immediately
// instead of only appearing when the first user signs up.
export async function verifySmtp() {
  const t = getTransporter();
  if (!t) {
    logger.warn('SMTP not configured; emails will be captured (dev) or skipped (prod), not sent');
    return false;
  }
  try {
    await t.verify();
    logger.info({ host: env.smtp.host, port: env.smtp.port }, 'SMTP connection OK; emails will be sent');
    return true;
  } catch (err) {
    logger.error({ err: err.message, host: env.smtp.host, port: env.smtp.port }, 'SMTP connection FAILED; check SMTP_* values in server/.env');
    return false;
  }
}

export async function assertEmailDeliveryAvailable() {
  const t = getTransporter();
  if (!t) {
    if (!env.isTest) throw unavailableError();
    return;
  }
  try {
    await t.verify();
  } catch (err) {
    logger.error({ err: err.message }, 'SMTP transport is unavailable');
    throw unavailableError();
  }
}

export async function sendEmail({ to, subject, text, link, required = false }) {
  const t = getTransporter();
  if (!t) {
    if (env.isProd) {
      logger.warn({ to, subject }, 'SMTP not configured; email not sent');
      if (required) throw unavailableError();
      return;
    }
    if (required && !env.isTest) throw unavailableError();
    outbox.push({ to, subject, text, link, at: new Date() });
    if (outbox.length > 200) outbox.shift();
    logger.info({ to, subject, link }, 'DEV email captured (no SMTP configured)');
    return;
  }
  try {
    await t.sendMail({ from: env.smtp.from, to, subject, text });
  } catch (err) {
    logger.error({ err: err.message, to }, 'Failed to send email');
    if (required) throw unavailableError();
  }
}

const url = (path, token) => `${env.clientUrl.split(',')[0].trim().replace(/\/$/, '')}${path}?token=${token}`;

export const sendVerificationEmail = (user, token) => {
  const link = url('/verify-email', token);
  return sendEmail({ to: user.email, subject: 'Verify your TeamFlow email', text: `Hi ${user.fullName},\n\nVerify your email: ${link}\n\nThis link expires in 24 hours.`, link });
};

export const sendPasswordResetEmail = (user, token) => {
  const link = url('/reset-password', token);
  return sendEmail({ to: user.email, subject: 'Reset your TeamFlow password', text: `Reset your password: ${link}\n\nThis link expires in 1 hour. Ignore this email if you did not request it.`, link });
};

export const sendLoginOtpEmail = (user, code) =>
  sendEmail({
    to: user.email,
    subject: 'Your TeamFlow sign-in code',
    text: `Hi ${user.fullName},\n\nYour TeamFlow sign-in code is: ${code}\n\nIt expires in 10 minutes. If you did not request this code, you can ignore this email.`,
    required: true,
  });

export const sendInvitationEmail = ({ email, orgName, inviterName, token }) => {
  const link = url('/invitations/accept', token);
  return sendEmail({ to: email, subject: `${inviterName} invited you to ${orgName} on TeamFlow`, text: `Accept your invitation: ${link}\n\nThis link expires in 7 days.`, link });
};