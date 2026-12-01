import { Router } from 'express';
import { body, query } from 'express-validator';
import * as c from '../controllers/adminController.js';
import { authenticate, requireSuperAdmin } from '../middleware/auth.js';
import { validate, allowQuery } from '../middleware/validate.js';
import { idParam, pageQuery } from '../validators/common.js';

const r = Router();
r.use(authenticate, requireSuperAdmin);
const list = ['page', 'limit', 'search', 'sort', 'order'];

r.get('/dashboard', c.dashboard);
r.get('/users', allowQuery(...list, 'status', 'role'), pageQuery, query('status').optional({ values: 'falsy' }).isIn(['active', 'suspended']), query('role').optional({ values: 'falsy' }).isIn(['user', 'superadmin']), validate, c.users);
r.patch('/users/:id/status', idParam(), body('isActive').isBoolean().withMessage('isActive must be boolean'), validate, c.setUserStatus);
r.get('/organisations', allowQuery(...list, 'plan'), pageQuery, query('plan').optional({ values: 'falsy' }).isIn(['free', 'pro', 'business']), validate, c.organisations);
r.get('/subscriptions', allowQuery(...list, 'plan', 'status'), pageQuery, validate, c.subscriptions);
r.get('/feature-flags', c.listFlags);
r.post('/feature-flags',
  body('key').isString().matches(/^[a-z0-9_]+$/).withMessage('Key: lowercase letters, numbers, underscores'),
  body('description').optional().isString().isLength({ max: 200 }),
  body('enabled').optional().isBoolean(),
  body('enabledForPlans').optional().isArray(),
  body('enabledForPlans.*').optional().isIn(['free', 'pro', 'business']),
  body('rolloutPercentage').optional().isInt({ min: 0, max: 100 }),
  validate, c.createFlag);
r.patch('/feature-flags/:id', idParam(),
  body('description').optional().isString().isLength({ max: 200 }),
  body('enabled').optional().isBoolean(),
  body('enabledForPlans').optional().isArray(),
  body('enabledForPlans.*').optional().isIn(['free', 'pro', 'business']),
  body('rolloutPercentage').optional().isInt({ min: 0, max: 100 }),
  validate, c.updateFlag);
r.get('/audit-logs', allowQuery(...list, 'action', 'actorId', 'from', 'to'), pageQuery, validate, c.auditLogs);
r.get('/system-health', c.health);

export default r;
