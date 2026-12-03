import { Router } from 'express';
import path from 'path';
import { param } from 'express-validator';
import authRoutes from './authRoutes.js';
import orgRoutes from './orgRoutes.js';
import adminRoutes from './adminRoutes.js';
import { workspaceRouter, taskRouter } from './workspaceRoutes.js';
import * as org from '../controllers/orgController.js';
import * as billing from '../controllers/billingController.js';
import * as notif from '../controllers/notificationController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { inviteTokenRules } from '../validators/coreValidators.js';
import { folderFor } from '../middleware/upload.js';
import { outbox } from '../services/emailService.js';
import { env } from '../config/env.js';
import { catchAsync } from '../utils/catchAsync.js';
import { AppError } from '../utils/AppError.js';

const api = Router();

api.use('/auth', authRoutes);
api.use('/organisations', orgRoutes);
api.use('/workspaces', workspaceRouter);
api.use('/tasks', taskRouter);
api.use('/admin', adminRoutes);

api.get('/plans', billing.plans); // public: pricing page

// Invitees can use their emailed token or manage invitations addressed to their account.
api.get('/invitations/received', authenticate, org.receivedInvitations);
api.post('/invitations/preview', inviteTokenRules, validate, org.previewInvitation);
api.post('/invitations/accept', authenticate, inviteTokenRules, validate, org.acceptInvitation);
api.post('/invitations/reject', authenticate, inviteTokenRules, validate, org.rejectInvitation);
api.post('/invitations/:inviteId/accept', authenticate, param('inviteId').isMongoId(), validate, org.acceptReceivedInvitation);
api.post('/invitations/:inviteId/reject', authenticate, param('inviteId').isMongoId(), validate, org.rejectReceivedInvitation);

// Notifications
api.get('/notifications', authenticate, notif.list);
api.patch('/notifications/read-all', authenticate, notif.markAllRead);
api.patch('/notifications/:id/read', authenticate, param('id').isMongoId(), validate, notif.markRead);

// Public avatars and logos use random, unguessable names. Task attachments are private (see taskRouter).
const publicFile = (kind) => (req, res, next) => {
  const name = path.basename(req.params.name);
  res.sendFile(path.join(folderFor(kind), name), { headers: { 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' } }, (err) => err && next(AppError.notFound('File not found')));
};
api.get('/files/avatars/:name', publicFile('avatars'));
api.get('/files/logos/:name', publicFile('logos'));

// Development-only mail outbox so verification / invitation flows work without SMTP (also used by e2e tests).
if (!env.isProd) {
  api.get('/dev/outbox', catchAsync(async (req, res) => {
    const items = (req.query.to ? outbox.filter((m) => m.to === req.query.to) : outbox)
      .filter((m) => m.subject !== 'Your TeamFlow sign-in code');
    res.json({ success: true, data: { emails: items.slice(-20), emailMode: env.smtp.host ? 'smtp' : 'development-outbox' } });
  }));
}

export default api;
