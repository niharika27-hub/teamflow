import * as svc from '../services/workspaceService.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok, created, paginated } from '../utils/response.js';
import { parseListQuery } from '../utils/pagination.js';
import { AppError } from '../utils/AppError.js';
import { attachmentUpload, runUpload, verifyUploadedFile, folderFor, removeStoredFile } from '../middleware/upload.js';
import { isFeatureEnabled } from '../services/planService.js';
import path from 'path';

/* ---------------------------- workspaces ---------------------------- */

export const listWorkspaces = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, ['createdAt', 'name']);
  const { items, total } = await svc.listWorkspaces(req.org._id, { ...q, status: req.query.status });
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const createWorkspace = catchAsync(async (req, res) => {
  const w = await svc.createWorkspace(req.org, req.user, req.body);
  created(res, { workspace: w }, 'Workspace created');
});

export const getWorkspace = catchAsync(async (req, res) => ok(res, { workspace: req.workspace }));

export const updateWorkspace = catchAsync(async (req, res) => {
  const w = await svc.updateWorkspace(req.workspace, req.org, req.user, req.body);
  ok(res, { workspace: w }, 'Workspace updated');
});

export const deleteWorkspace = catchAsync(async (req, res) => {
  await svc.deleteWorkspace(req.workspace, req.org, req.user);
  ok(res, {}, 'Workspace deleted');
});

/* ------------------------------ tasks ------------------------------- */

const taskSort = ['createdAt', 'dueDate', 'priority', 'title', 'updatedAt'];

export const listTasks = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, taskSort);
  const { items, total } = await svc.listTasks(req.org._id, { ...q, workspaceId: req.workspace._id, status: req.query.status, priority: req.query.priority, assignedTo: req.query.assignedTo });
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const listOrgTasks = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query, taskSort);
  const { items, total } = await svc.listTasks(req.org._id, { ...q, workspaceId: req.query.workspaceId, status: req.query.status, priority: req.query.priority, assignedTo: req.query.assignedTo });
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const createTask = catchAsync(async (req, res) => {
  const t = await svc.createTask(req.org, req.workspace, req.user, req.body);
  created(res, { task: t }, 'Task created');
});

export const getTask = catchAsync(async (req, res) => {
  await req.task.populate('assignedTo', 'fullName avatar');
  ok(res, { task: req.task });
});

export const updateTask = catchAsync(async (req, res) => {
  svc.assertCanModifyTask(req.task, req.user, req.role);
  const t = await svc.updateTask(req.task, req.org, req.user, req.body);
  ok(res, { task: t }, 'Task updated');
});

export const updateTaskStatus = catchAsync(async (req, res) => {
  svc.assertCanModifyTask(req.task, req.user, req.role);
  const t = await svc.updateStatus(req.task, req.org, req.user, req.body.status);
  ok(res, { task: t }, 'Status updated');
});

export const deleteTask = catchAsync(async (req, res) => {
  svc.assertCanModifyTask(req.task, req.user, req.role);
  await svc.deleteTask(req.task, req.org, req.user);
  ok(res, {}, 'Task deleted');
});

export const addAttachment = catchAsync(async (req, res) => {
  svc.assertCanModifyTask(req.task, req.user, req.role);
  if (!(await isFeatureEnabled(req.org, 'file_attachments'))) {
    throw AppError.forbidden('File attachments are not available on your plan', 'FEATURE_UNAVAILABLE');
  }
  await runUpload(attachmentUpload, req, res);
  if (!req.file) throw AppError.badRequest('No file uploaded', 'NO_FILE');
  await verifyUploadedFile(req.file);
  const t = await svc.addAttachment(req.task, req.org, req.user, req.file);
  created(res, { task: t }, 'Attachment uploaded');
});

// Private files: only members of the task's organisation (checked by scope('task')) can download.
export const downloadAttachment = catchAsync(async (req, res) => {
  const att = req.task.attachments.id(req.params.attId);
  if (!att) throw AppError.notFound('Attachment not found');
  res.download(path.join(folderFor('attachments'), path.basename(att.filename)), att.originalName);
});

export const deleteAttachment = catchAsync(async (req, res) => {
  svc.assertCanModifyTask(req.task, req.user, req.role);
  const att = req.task.attachments.id(req.params.attId);
  if (!att) throw AppError.notFound('Attachment not found');
  const { Organisation } = await import('../models/index.js');
  await Organisation.updateOne({ _id: req.org._id }, { $inc: { storageBytes: -att.size } });
  await removeStoredFile('attachments', att.filename);
  att.deleteOne();
  await req.task.save();
  ok(res, {}, 'Attachment removed');
});
