import { api, auth, startDb, stopDb, resetDb, createUser, createOrg, addMember } from './helpers.js';
import { Organisation, Task, Workspace, UsageRecord, FeatureFlag, Notification, AuditLog } from '../src/models/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const O = '/api/v1/organisations';
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(32)]);

async function ctx(plan = 'free') {
  const owner = await createUser({ fullName: 'Olivia Owner' });
  const org = await createOrg(owner.token);
  if (plan !== 'free') await Organisation.updateOne({ _id: org.id }, { plan });
  const ws = await api().post(`${O}/${org.id}/workspaces`).set(auth(owner.token)).send({ name: 'Main' }).expect(201);
  return { owner, org, ws: ws.body.data.workspace };
}

describe('workspace CRUD', () => {
  it('creates, searches, updates and deletes workspaces with task counts', async () => {
    const { owner, org, ws } = await ctx('pro');
    await api().post(`${O}/${org.id}/workspaces`).set(auth(owner.token)).send({ name: 'Design Sprint' }).expect(201);
    await api().post(`/api/v1/workspaces/${ws._id}/tasks`).set(auth(owner.token)).send({ title: 'T1' }).expect(201);

    const all = await api().get(`${O}/${org.id}/workspaces`).set(auth(owner.token)).expect(200);
    expect(all.body.data.pagination.total).toBe(2);
    expect(all.body.data.items.find((w) => w._id === ws._id).taskCount).toBe(1);
    const found = await api().get(`${O}/${org.id}/workspaces?search=design`).set(auth(owner.token)).expect(200);
    expect(found.body.data.items).toHaveLength(1);

    await api().patch(`/api/v1/workspaces/${ws._id}`).set(auth(owner.token)).send({ name: 'Renamed' }).expect(200);
    await api().delete(`/api/v1/workspaces/${ws._id}`).set(auth(owner.token)).expect(200);
    expect(await Task.countDocuments({ workspaceId: ws._id })).toBe(0); // cascade
    await api().get(`/api/v1/workspaces/${ws._id}`).set(auth(owner.token)).expect(404);
  });
});

describe('task CRUD, status and permissions', () => {
  it('creates, filters, updates and deletes tasks; drag-and-drop status persists', async () => {
    const { owner, ws } = await ctx('pro');
    const mk = (b) => api().post(`/api/v1/workspaces/${ws._id}/tasks`).set(auth(owner.token)).send(b).expect(201);
    const t1 = (await mk({ title: 'Write docs', priority: 'high', dueDate: '2030-01-01' })).body.data.task;
    await mk({ title: 'Fix bug', priority: 'urgent' });

    const urgent = await api().get(`/api/v1/workspaces/${ws._id}/tasks?priority=urgent`).set(auth(owner.token)).expect(200);
    expect(urgent.body.data.items.map((t) => t.title)).toEqual(['Fix bug']);
    const search = await api().get(`/api/v1/workspaces/${ws._id}/tasks?search=docs`).set(auth(owner.token)).expect(200);
    expect(search.body.data.items).toHaveLength(1);

    await api().patch(`/api/v1/tasks/${t1._id}/status`).set(auth(owner.token)).send({ status: 'in_review' }).expect(200);
    expect((await Task.findById(t1._id)).status).toBe('in_review');
    await api().patch(`/api/v1/tasks/${t1._id}/status`).set(auth(owner.token)).send({ status: 'bogus' }).expect(422);

    await api().patch(`/api/v1/tasks/${t1._id}`).set(auth(owner.token)).send({ title: 'Docs v2', priority: 'low' }).expect(200);
    await api().delete(`/api/v1/tasks/${t1._id}`).set(auth(owner.token)).expect(200);
    expect(await AuditLog.countDocuments({ action: 'task.delete' })).toBe(1);
  });

  it('validates task input', async () => {
    const { owner, ws } = await ctx();
    const res = await api().post(`/api/v1/workspaces/${ws._id}/tasks`).set(auth(owner.token)).send({ title: '', priority: 'super', dueDate: 'tomorrow-ish' }).expect(422);
    expect(res.body.errors.map((e) => e.field)).toEqual(expect.arrayContaining(['title', 'priority', 'dueDate']));
  });

  it('assigns tasks only to organisation members and notifies the assignee', async () => {
    const { owner, org, ws } = await ctx();
    const member = await createUser();
    const outsider = await createUser();
    await addMember(owner.token, org.id, member, 'member');
    const url = `/api/v1/workspaces/${ws._id}/tasks`;
    await api().post(url).set(auth(owner.token)).send({ title: 'x', assignedTo: String(outsider.user._id) }).expect(400);
    await api().post(url).set(auth(owner.token)).send({ title: 'x', assignedTo: String(member.user._id) }).expect(201);
    expect(await Notification.countDocuments({ userId: member.user._id, type: 'task_assigned' })).toBe(1);
  });

  it('members can only edit/delete their own or assigned tasks', async () => {
    const { owner, org, ws } = await ctx();
    const member = await createUser();
    await addMember(owner.token, org.id, member, 'member');
    const url = `/api/v1/workspaces/${ws._id}/tasks`;
    const ownersTask = (await api().post(url).set(auth(owner.token)).send({ title: 'Owner task' }).expect(201)).body.data.task;
    const mine = (await api().post(url).set(auth(member.token)).send({ title: 'Mine' }).expect(201)).body.data.task;
    await api().patch(`/api/v1/tasks/${ownersTask._id}`).set(auth(member.token)).send({ title: 'edit' }).expect(403);
    await api().delete(`/api/v1/tasks/${ownersTask._id}`).set(auth(member.token)).expect(403);
    await api().patch(`/api/v1/tasks/${mine._id}/status`).set(auth(member.token)).send({ status: 'completed' }).expect(200);
    await api().delete(`/api/v1/tasks/${mine._id}`).set(auth(member.token)).expect(200);
  });
});

describe('subscription limits and quota enforcement', () => {
  it('blocks workspace creation at the plan limit with 409 and an upgrade hint', async () => {
    const { owner, org } = await ctx(); // free = 2 workspaces, 1 already created
    await api().post(`${O}/${org.id}/workspaces`).set(auth(owner.token)).send({ name: 'Second' }).expect(201);
    const res = await api().post(`${O}/${org.id}/workspaces`).set(auth(owner.token)).send({ name: 'Third' }).expect(409);
    expect(res.body.code).toBe('PLAN_LIMIT_REACHED');
    expect(res.body.errors[0]).toMatchObject({ resource: 'workspaces', limit: 2, upgrade: true });
    expect(await Workspace.countDocuments({ organisationId: org.id })).toBe(2);
  });

  it('enforces the active-task limit; completed tasks do not count', async () => {
    const { owner, org, ws } = await ctx();
    await Organisation.updateOne({ _id: org.id }, { plan: 'free' });
    const { Plan } = await import('../src/models/index.js');
    await Plan.updateOne({ slug: 'free' }, { 'limits.activeTasks': 2 });
    const url = `/api/v1/workspaces/${ws._id}/tasks`;
    const t1 = (await api().post(url).set(auth(owner.token)).send({ title: 'a' }).expect(201)).body.data.task;
    await api().post(url).set(auth(owner.token)).send({ title: 'b' }).expect(201);
    await api().post(url).set(auth(owner.token)).send({ title: 'c' }).expect(409);
    await api().patch(`/api/v1/tasks/${t1._id}/status`).set(auth(owner.token)).send({ status: 'completed' }).expect(200);
    await api().post(url).set(auth(owner.token)).send({ title: 'c' }).expect(201);
    // re-opening a completed task is also limited
    await api().patch(`/api/v1/tasks/${t1._id}/status`).set(auth(owner.token)).send({ status: 'todo' }).expect(409);
    await Plan.updateOne({ slug: 'free' }, { 'limits.activeTasks': 50 });
  });

  it('parallel requests cannot bypass the quota', async () => {
    const { owner, org, ws } = await ctx();
    const { Plan } = await import('../src/models/index.js');
    await Plan.updateOne({ slug: 'free' }, { 'limits.activeTasks': 3 });
    const url = `/api/v1/workspaces/${ws._id}/tasks`;
    const results = await Promise.all(Array.from({ length: 10 }, (_, i) => api().post(url).set(auth(owner.token)).send({ title: `p${i}` })));
    const created = results.filter((r) => r.status === 201).length;
    expect(created).toBeLessThanOrEqual(3);
    expect(await Task.countActive(org.id)).toBeLessThanOrEqual(3);
    expect(results.every((r) => [201, 409].includes(r.status))).toBe(true);
    await Plan.updateOne({ slug: 'free' }, { 'limits.activeTasks': 50 });
  });

  it('blocks adding members beyond the plan limit (free = 3)', async () => {
    const { owner, org } = await ctx();
    const users = await Promise.all([createUser(), createUser(), createUser()]);
    await addMember(owner.token, org.id, users[0]);
    await addMember(owner.token, org.id, users[1]);
    const res = await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: users[2].email }).expect(409);
    expect(res.body.code).toBe('PLAN_LIMIT_REACHED');
  });

  it('returns 429 once the monthly metered API quota is exhausted, but usage stays readable', async () => {
    const { owner, org } = await ctx();
    const { Plan } = await import('../src/models/index.js');
    await Plan.updateOne({ slug: 'free' }, { 'limits.apiRequests': 5 });
    const results = [];
    for (let i = 0; i < 8; i += 1) results.push((await api().get(`${O}/${org.id}`).set(auth(owner.token))).status);
    expect(results.filter((s) => s === 200).length).toBeLessThanOrEqual(5);
    expect(results).toContain(429);
    const usage = await api().get(`${O}/${org.id}/usage`).set(auth(owner.token)).expect(200); // not metered
    expect(usage.body.data.usage.apiRequests.used).toBe(5);
    const rec = await UsageRecord.findOne({ organisationId: org.id, metric: 'api_requests' });
    expect(rec.quantity).toBe(5);
    await Plan.updateOne({ slug: 'free' }, { 'limits.apiRequests': 1000 });
  });
});

describe('feature gating and flags', () => {
  it('returns 403 FEATURE_UNAVAILABLE for audit logs/export on the free plan and allows them on pro', async () => {
    const { owner, org } = await ctx();
    const denied = await api().get(`${O}/${org.id}/audit-logs`).set(auth(owner.token)).expect(403);
    expect(denied.body.code).toBe('FEATURE_UNAVAILABLE');
    expect(denied.body.errors[0].upgrade).toBe(true);
    await api().get(`${O}/${org.id}/usage/export`).set(auth(owner.token)).expect(403);

    await Organisation.updateOne({ _id: org.id }, { plan: 'pro' });
    const logs = await api().get(`${O}/${org.id}/audit-logs?action=organisation.create`).set(auth(owner.token)).expect(200);
    expect(logs.body.data.items.length).toBe(1);
    const csv = await api().get(`${O}/${org.id}/export/tasks`).set(auth(owner.token)).expect(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.text.split('\n')[0]).toBe('title,status,priority,dueDate,createdAt');
  });

  it('a disabled flag blocks the feature even on a plan that allows it; rollout is deterministic', async () => {
    const { owner, org } = await ctx('pro');
    await api().get(`${O}/${org.id}/audit-logs`).set(auth(owner.token)).expect(200);
    await FeatureFlag.updateOne({ key: 'audit_logs' }, { enabled: false });
    await api().get(`${O}/${org.id}/audit-logs`).set(auth(owner.token)).expect(403);
    await FeatureFlag.updateOne({ key: 'audit_logs' }, { enabled: true, rolloutPercentage: 0 });
    await api().get(`${O}/${org.id}/audit-logs`).set(auth(owner.token)).expect(403);
    await FeatureFlag.updateOne({ key: 'audit_logs' }, { enabled: true, rolloutPercentage: 100 });
    await api().get(`${O}/${org.id}/audit-logs`).set(auth(owner.token)).expect(200);
    const info = await api().get(`${O}/${org.id}`).set(auth(owner.token)).expect(200);
    expect(info.body.data.features).toEqual(expect.arrayContaining(['audit_logs', 'data_export']));
  });
});

describe('dashboard & usage (aggregations)', () => {
  it('computes dashboard stats from real documents', async () => {
    const { owner, org, ws } = await ctx('pro');
    const url = `/api/v1/workspaces/${ws._id}/tasks`;
    const t = (await api().post(url).set(auth(owner.token)).send({ title: 'a' }).expect(201)).body.data.task;
    await api().post(url).set(auth(owner.token)).send({ title: 'b', status: 'in_progress' }).expect(201);
    await api().patch(`/api/v1/tasks/${t._id}/status`).set(auth(owner.token)).send({ status: 'completed' }).expect(200);
    const res = await api().get(`${O}/${org.id}/dashboard`).set(auth(owner.token)).expect(200);
    const d = res.body.data;
    expect(d.stats).toMatchObject({ members: 1, activeWorkspaces: 1, totalTasks: 2, completedTasks: 1 });
    expect(d.charts.taskStatus.find((s) => s.status === 'in_progress').count).toBe(1);
    expect(d.charts.weeklyActivity).toHaveLength(7);
    expect(d.subscription.plan).toBe('pro');
    expect(d.recentActivity.length).toBeGreaterThan(0);
    expect(d.usage.activeTasks).toMatchObject({ used: 1, limit: 500 });
  });
});

describe('file uploads', () => {
  it('accepts a valid image attachment, rejects disguised executables and bad types, and checks access', async () => {
    const { owner, ws } = await ctx('pro');
    const task = (await api().post(`/api/v1/workspaces/${ws._id}/tasks`).set(auth(owner.token)).send({ title: 'With file' }).expect(201)).body.data.task;
    const up = (buf, name, type) => api().post(`/api/v1/tasks/${task._id}/attachments`).set(auth(owner.token)).attach('file', buf, { filename: name, contentType: type });

    const ok = await up(png, 'pic.png', 'image/png').expect(201);
    const att = ok.body.data.task.attachments[0];
    expect(att.filename).toMatch(/^[0-9a-f-]{36}\.png$/); // unique server-generated name
    expect(att.originalName).toBe('pic.png');

    await up(Buffer.from('MZ\x90\x00 evil'), 'evil.png', 'image/png').expect(400); // content is not a PNG
    const bad = await up(Buffer.from('#!/bin/sh'), 'run.sh', 'application/x-sh').expect(400);
    expect(bad.body.code).toBe('FILE_TYPE_NOT_ALLOWED');
    await api().post(`/api/v1/tasks/${task._id}/attachments`).set(auth(owner.token)).expect(400); // no file

    await api().get(`/api/v1/tasks/${task._id}/attachments/${att._id}`).set(auth(owner.token)).expect(200);
    const stranger = await createUser();
    await api().get(`/api/v1/tasks/${task._id}/attachments/${att._id}`).set(auth(stranger.token)).expect(404);

    const org = await Organisation.findById(task.organisationId);
    expect(org.storageBytes).toBe(png.length);
    await api().delete(`/api/v1/tasks/${task._id}`).set(auth(owner.token)).expect(200);
    expect((await Organisation.findById(task.organisationId)).storageBytes).toBe(0);
  });

  it('uploads and replaces a profile picture', async () => {
    const u = await createUser();
    const send = () => api().post('/api/v1/auth/avatar').set(auth(u.token)).attach('file', png, { filename: 'a.png', contentType: 'image/png' }).expect(200);
    const first = (await send()).body.data.user.avatar;
    const second = (await send()).body.data.user.avatar;
    expect(first).not.toBe(second);
    await api().get(`/api/v1/files/avatars/${second}`).expect(200);
    await api().get(`/api/v1/files/avatars/${first}`).expect(404); // replaced file deleted
  });
});
