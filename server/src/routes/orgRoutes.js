import { Router } from 'express';
import * as c from '../controllers/orgController.js';
import * as ws from '../controllers/workspaceController.js';
import * as billing from '../controllers/billingController.js';
import * as logs from '../controllers/auditController.js';
import { authenticate } from '../middleware/auth.js';
import { scope, requireRole, requireFeature } from '../middleware/orgContext.js';
import { validate, allowQuery } from '../middleware/validate.js';
import { pageQuery } from '../validators/common.js';
import * as v from '../validators/coreValidators.js';
import { body, param } from 'express-validator';

const r = Router();
r.use(authenticate);

// Organisation CRUD
r.post('/', v.orgCreateRules, validate, c.create);
r.get('/', c.list);
r.get('/:id', scope('org'), c.get);
r.patch('/:id', scope('org'), requireRole('owner', 'admin'), v.orgUpdateRules, validate, c.update);
r.post('/:id/logo', scope('org'), requireRole('owner', 'admin'), c.uploadLogo);
r.delete('/:id', scope('org'), requireRole('owner'), c.remove);
r.post('/:id/transfer-ownership', scope('org'), requireRole('owner'), v.transferRules, validate, c.transfer);
r.get('/:id/dashboard', scope('org'), c.dashboard);

// Team
r.get('/:id/members', allowQuery(...v.LIST_PARAMS, 'role'), scope('org'), pageQuery, v.memberQuery, validate, c.members);
r.post('/:id/invitations', scope('org'), requireRole('owner', 'admin'), v.inviteRules, validate, c.invite);
r.get('/:id/invitations', allowQuery(...v.LIST_PARAMS, 'status'), scope('org'), requireRole('owner', 'admin'), pageQuery, v.inviteQuery, validate, c.invitations);
r.delete('/:id/invitations/:inviteId', scope('org'), requireRole('owner', 'admin'), param('inviteId').isMongoId(), validate, c.revokeInvitation);
r.post('/:id/invitations/:inviteId/resend', scope('org'), requireRole('owner', 'admin'), param('inviteId').isMongoId(), validate, c.resendInvitation);
r.patch('/:id/members/:userId/role', scope('org'), requireRole('owner'), param('userId').isMongoId(), v.roleRules, validate, c.updateRole);
r.delete('/:id/members/:userId', scope('org'), param('userId').isMongoId(), validate, c.removeMember);

// Workspaces
r.get('/:id/workspaces', allowQuery(...v.LIST_PARAMS, 'status'), scope('org'), pageQuery, v.workspaceQuery, validate, ws.listWorkspaces);
r.post('/:id/workspaces', scope('org'), requireRole('owner', 'admin'), v.workspaceCreateRules, validate, ws.createWorkspace);

// Tasks across the whole organisation (for "my tasks" / search)
r.get('/:id/tasks', allowQuery(...v.LIST_PARAMS, 'status', 'priority', 'assignedTo', 'workspaceId'), scope('org'), pageQuery, v.taskQuery, validate, ws.listOrgTasks);

// Billing, usage and logs. Usage/billing reads are not metered so users can always see why they are blocked.
r.get('/:id/subscription', scope('org', { meter: false }), billing.getSubscription);
r.get('/:id/invoices', scope('org', { meter: false }), requireRole('owner'), billing.getInvoices);
r.post('/:id/billing/checkout', scope('org', { meter: false }), requireRole('owner'), billing.checkout);
r.post('/:id/billing/paypal/complete', scope('org', { meter: false }), requireRole('owner'), body('subscriptionId').isString().isLength({ min: 1, max: 64 }).matches(/^[A-Za-z0-9_-]+$/), validate, billing.completePaypalCheckout);
r.post('/:id/billing/portal', scope('org', { meter: false }), requireRole('owner'), billing.portal);
r.post('/:id/billing/cancel', scope('org', { meter: false }), requireRole('owner'), billing.cancel);
r.get('/:id/usage', scope('org', { meter: false }), requireRole('owner', 'admin'), billing.getUsage);
r.get('/:id/usage/export', scope('org', { meter: false }), requireRole('owner', 'admin'), requireFeature('data_export'), billing.exportUsage);
r.get('/:id/export/tasks', scope('org', { meter: false }), requireRole('owner', 'admin'), requireFeature('data_export'), billing.exportTasks);
r.get('/:id/audit-logs', allowQuery(...v.LIST_PARAMS, 'action', 'actorId', 'from', 'to'), scope('org'), requireRole('owner', 'admin'), requireFeature('audit_logs'), pageQuery, validate, logs.orgLogs);

export default r;
