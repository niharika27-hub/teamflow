import { Workspace, Task, Membership, Organisation } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { escapeRegex } from '../utils/pagination.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { getPlan } from './planService.js';
import { createWithinLimit, limitError, warnIfNearLimit } from './usageService.js';
import { removeStoredFile } from '../middleware/upload.js';

/* ------------------------------ Workspaces ------------------------------ */

export async function listWorkspaces(orgId, { search, status, skip, limit, sort }) {
  const filter = { organisationId: orgId };
  if (status) filter.status = status;
  if (search) filter.name = new RegExp(escapeRegex(search), 'i');
  const [items, total] = await Promise.all([
    Workspace.find(filter).sort(sort).skip(skip).limit(limit).populate('createdBy', 'fullName').lean(),
    Workspace.countDocuments(filter),
  ]);
  // One aggregation gives task counts for all returned workspaces (avoids N+1 queries).
  const counts = await Task.aggregate([
    { $match: { organisationId: orgId, workspaceId: { $in: items.map((w) => w._id) } } },
    { $group: { _id: '$workspaceId', total: { $sum: 1 }, done: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } } } },
  ]);
  const map = Object.fromEntries(counts.map((c) => [String(c._id), c]));
  return {
    items: items.map((w) => ({ ...w, taskCount: map[String(w._id)]?.total || 0, completedCount: map[String(w._id)]?.done || 0 })),
    total,
  };
}

export async function createWorkspace(org, actor, { name, description = '' }) {
  const plan = await getPlan(org.plan);
  const ws = await createWithinLimit({
    Model: Workspace, countFilter: { organisationId: org._id, status: 'active' }, limit: plan.limits.workspaces, resource: 'workspaces',
    data: { organisationId: org._id, name, description, createdBy: actor._id },
  });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'workspace.create', resourceType: 'workspace', resourceId: ws._id, metadata: { name } });
  await warnIfNearLimit(org, 'workspaces');
  return ws;
}

export async function updateWorkspace(ws, org, actor, patch) {
  const before = ws.status;
  for (const k of ['name', 'description', 'status']) if (patch[k] !== undefined) ws[k] = patch[k];
  if (before === 'archived' && ws.status === 'active') {
    const plan = await getPlan(org.plan);
    if ((await Workspace.countDocuments({ organisationId: org._id, status: 'active' })) >= plan.limits.workspaces) throw limitError('workspaces', plan.limits.workspaces);
  }
  await ws.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'workspace.update', resourceType: 'workspace', resourceId: ws._id });
  return ws;
}

export async function deleteWorkspace(ws, org, actor) {
  await deleteTaskFiles({ workspaceId: ws._id });
  await Task.deleteMany({ workspaceId: ws._id });
  await Workspace.deleteOne({ _id: ws._id });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'workspace.delete', resourceType: 'workspace', resourceId: ws._id, metadata: { name: ws.name } });
}

/* -------------------------------- Tasks --------------------------------- */

async function assertAssignable(orgId, userId) {
  if (!userId) return;
  if (!(await Membership.exists({ organisationId: orgId, userId }))) {
    throw AppError.badRequest('Assignee must be a member of this organisation', 'INVALID_ASSIGNEE');
  }
}

export async function listTasks(orgId, { workspaceId, search, status, priority, assignedTo, skip, limit, sort }) {
  const filter = { organisationId: orgId };
  if (workspaceId) filter.workspaceId = workspaceId;
  if (status) filter.status = status;
  if (priority) filter.priority = priority;
  if (assignedTo) filter.assignedTo = assignedTo;
  if (search) filter.title = new RegExp(escapeRegex(search), 'i');
  const [items, total] = await Promise.all([
    Task.find(filter).sort(sort).skip(skip).limit(limit).populate('assignedTo', 'fullName avatar').select('-__v').lean({ virtuals: true }),
    Task.countDocuments(filter),
  ]);
  return { items, total };
}

export async function createTask(org, ws, actor, data) {
  await assertAssignable(org._id, data.assignedTo);
  const plan = await getPlan(org.plan);
  const status = data.status || 'todo';
  const doc = {
    organisationId: org._id, workspaceId: ws._id, createdBy: actor._id,
    title: data.title, description: data.description, priority: data.priority, status,
    dueDate: data.dueDate || null, assignedTo: data.assignedTo || null,
  };
  // Completed tasks do not count as "active", so only active ones are limited.
  const task = status === 'completed'
    ? await Task.create(doc)
    : await createWithinLimit({ Model: Task, countFilter: { organisationId: org._id, status: { $ne: 'completed' } }, limit: plan.limits.activeTasks, resource: 'activeTasks', data: doc });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'task.create', resourceType: 'task', resourceId: task._id, metadata: { title: task.title } });
  if (task.assignedTo && String(task.assignedTo) !== String(actor._id)) {
    await notify({ userId: task.assignedTo, organisationId: org._id, type: 'task_assigned', title: 'New task assigned', message: `${actor.fullName} assigned you "${task.title}".` });
  }
  await warnIfNearLimit(org, 'activeTasks');
  return task;
}

/** Members may edit tasks they created or are assigned to; admins/owners can edit any task. */
export function assertCanModifyTask(task, user, role) {
  if (['owner', 'admin'].includes(role)) return;
  const mine = String(task.createdBy) === String(user._id) || (task.assignedTo && String(task.assignedTo) === String(user._id));
  if (!mine) throw AppError.forbidden('You can only modify tasks you created or are assigned to', 'INSUFFICIENT_ROLE');
}

async function assertCanReactivate(org, task, nextStatus) {
  if (task.status === 'completed' && nextStatus && nextStatus !== 'completed') {
    const plan = await getPlan(org.plan);
    if ((await Task.countActive(org._id)) >= plan.limits.activeTasks) throw limitError('activeTasks', plan.limits.activeTasks);
  }
}

export async function updateTask(task, org, actor, patch) {
  if (patch.assignedTo !== undefined) await assertAssignable(org._id, patch.assignedTo);
  await assertCanReactivate(org, task, patch.status);
  const prevAssignee = task.assignedTo ? String(task.assignedTo) : null;
  for (const k of ['title', 'description', 'priority', 'status', 'dueDate', 'assignedTo']) {
    if (patch[k] !== undefined) task[k] = patch[k] === '' ? null : patch[k];
  }
  await task.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'task.update', resourceType: 'task', resourceId: task._id });
  const nextAssignee = task.assignedTo ? String(task.assignedTo) : null;
  if (nextAssignee && nextAssignee !== prevAssignee && nextAssignee !== String(actor._id)) {
    await notify({ userId: nextAssignee, organisationId: org._id, type: 'task_assigned', title: 'New task assigned', message: `${actor.fullName} assigned you "${task.title}".` });
  }
  return task;
}

export async function updateStatus(task, org, actor, status) {
  await assertCanReactivate(org, task, status);
  task.status = status;
  await task.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'task.status_change', resourceType: 'task', resourceId: task._id, metadata: { status } });
  return task;
}

async function deleteTaskFiles(filter) {
  const tasks = await Task.find({ ...filter, 'attachments.0': { $exists: true } }).select('organisationId attachments').lean();
  for (const t of tasks) {
    const bytes = t.attachments.reduce((n, a) => n + (a.size || 0), 0);
     
    await Promise.all(t.attachments.map((a) => removeStoredFile('attachments', a.filename)));
     
    await Organisation.updateOne({ _id: t.organisationId }, { $inc: { storageBytes: -bytes } });
  }
}

export async function deleteTask(task, org, actor) {
  await deleteTaskFiles({ _id: task._id });
  await Task.deleteOne({ _id: task._id });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'task.delete', resourceType: 'task', resourceId: task._id, metadata: { title: task.title } });
}

/** Add an attachment, reserving storage atomically so the plan's storage limit cannot be bypassed. */
export async function addAttachment(task, org, actor, file) {
  const plan = await getPlan(org.plan);
  const limitBytes = plan.limits.storageMb * 1024 * 1024;
  const reserved = await Organisation.findOneAndUpdate(
    { _id: org._id, storageBytes: { $lte: limitBytes - file.size } },
    { $inc: { storageBytes: file.size } },
    { returnDocument: 'after' }
  );
  if (!reserved) {
    await removeStoredFile('attachments', file.filename);
    const err = AppError.conflict('Storage limit reached. Upgrade your plan to upload more files.', 'PLAN_LIMIT_REACHED');
    err.errors = [{ resource: 'storage', upgrade: true }];
    throw err;
  }
  task.attachments.push({ filename: file.filename, originalName: file.originalname.slice(0, 200), mimeType: file.mimetype, size: file.size, uploadedBy: actor._id });
  await task.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'task.attachment_add', resourceType: 'task', resourceId: task._id, metadata: { name: file.originalname.slice(0, 200) } });
  return task;
}
