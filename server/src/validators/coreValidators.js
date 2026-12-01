import { body, query } from 'express-validator';
import { emailRule } from './common.js';
import { TASK_STATUSES, TASK_PRIORITIES } from '../models/Task.js';

export const orgCreateRules = [
  body('name').isString().trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters'),
  body('description').optional().isString().isLength({ max: 500 }),
];
export const orgUpdateRules = [
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters'),
  body('description').optional().isString().isLength({ max: 500 }),
];
export const transferRules = [body('userId').isMongoId().withMessage('userId is required')];

export const inviteRules = [emailRule(), body('role').optional().isIn(['admin', 'member'])];
export const inviteTokenRules = [body('token').isString().isLength({ min: 10, max: 200 })];
export const roleRules = [body('role').isIn(['admin', 'member']).withMessage('Role must be admin or member')];

export const memberQuery = [query('role').optional({ values: 'falsy' }).isIn(['owner', 'admin', 'member'])];
export const inviteQuery = [query('status').optional({ values: 'falsy' }).isIn(['pending', 'accepted', 'expired', 'revoked', 'rejected'])];

export const workspaceCreateRules = [
  body('name').isString().trim().isLength({ min: 2, max: 80 }).withMessage('Name must be 2-80 characters'),
  body('description').optional().isString().isLength({ max: 500 }),
];
export const workspaceUpdateRules = [
  body('name').optional().isString().trim().isLength({ min: 2, max: 80 }),
  body('description').optional().isString().isLength({ max: 500 }),
  body('status').optional().isIn(['active', 'archived']),
];
export const workspaceQuery = [query('status').optional({ values: 'falsy' }).isIn(['active', 'archived'])];

export const taskCreateRules = [
  body('title').isString().trim().isLength({ min: 1, max: 160 }).withMessage('Title is required (max 160 chars)'),
  body('description').optional().isString().isLength({ max: 4000 }),
  body('status').optional().isIn(TASK_STATUSES),
  body('priority').optional().isIn(TASK_PRIORITIES),
  body('dueDate').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid due date'),
  body('assignedTo').optional({ values: 'falsy' }).isMongoId().withMessage('Invalid assignee'),
];
export const taskUpdateRules = [
  body('title').optional().isString().trim().isLength({ min: 1, max: 160 }),
  body('description').optional().isString().isLength({ max: 4000 }),
  body('status').optional().isIn(TASK_STATUSES),
  body('priority').optional().isIn(TASK_PRIORITIES),
  body('dueDate').optional({ values: 'null' }).custom((v) => v === '' || !Number.isNaN(Date.parse(v))).withMessage('Invalid due date'),
  body('assignedTo').optional({ values: 'null' }).custom((v) => v === '' || /^[a-f\d]{24}$/i.test(v)).withMessage('Invalid assignee'),
];
export const taskStatusRules = [body('status').isIn(TASK_STATUSES).withMessage('Invalid status')];
export const taskQuery = [
  query('status').optional({ values: 'falsy' }).isIn(TASK_STATUSES),
  query('priority').optional({ values: 'falsy' }).isIn(TASK_PRIORITIES),
  query('assignedTo').optional({ values: 'falsy' }).isMongoId(),
];

export const LIST_PARAMS = ['page', 'limit', 'search', 'sort', 'order'];
