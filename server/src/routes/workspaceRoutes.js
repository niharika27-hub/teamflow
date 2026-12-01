import { Router } from 'express';
import { param } from 'express-validator';
import * as c from '../controllers/workspaceController.js';
import { authenticate } from '../middleware/auth.js';
import { scope, requireRole } from '../middleware/orgContext.js';
import { validate, allowQuery } from '../middleware/validate.js';
import { pageQuery } from '../validators/common.js';
import * as v from '../validators/coreValidators.js';

// Mounted at /workspaces
export const workspaceRouter = Router();
workspaceRouter.use(authenticate);
workspaceRouter.get('/:id', scope('workspace'), c.getWorkspace);
workspaceRouter.patch('/:id', scope('workspace'), requireRole('owner', 'admin'), v.workspaceUpdateRules, validate, c.updateWorkspace);
workspaceRouter.delete('/:id', scope('workspace'), requireRole('owner', 'admin'), c.deleteWorkspace);
workspaceRouter.get('/:id/tasks', allowQuery(...v.LIST_PARAMS, 'status', 'priority', 'assignedTo'), scope('workspace'), pageQuery, v.taskQuery, validate, c.listTasks);
workspaceRouter.post('/:id/tasks', scope('workspace'), v.taskCreateRules, validate, c.createTask);

// Mounted at /tasks
export const taskRouter = Router();
taskRouter.use(authenticate);
taskRouter.get('/:id', scope('task'), c.getTask);
taskRouter.patch('/:id', scope('task'), v.taskUpdateRules, validate, c.updateTask);
taskRouter.delete('/:id', scope('task'), c.deleteTask);
taskRouter.patch('/:id/status', scope('task'), v.taskStatusRules, validate, c.updateTaskStatus);
taskRouter.post('/:id/attachments', scope('task'), c.addAttachment);
taskRouter.get('/:id/attachments/:attId', scope('task'), param('attId').isMongoId(), validate, c.downloadAttachment);
taskRouter.delete('/:id/attachments/:attId', scope('task'), param('attId').isMongoId(), validate, c.deleteAttachment);
