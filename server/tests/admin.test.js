import { api, auth, startDb, stopDb, resetDb, createUser, createOrg } from './helpers.js';
import { Organisation, FeatureFlag, Notification, User } from '../src/models/index.js';
import { PASSWORD } from './helpers.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const A = '/api/v1/admin';

describe('super admin access control', () => {
  it('requires a global superadmin role for every admin endpoint', async () => {
    const user = await createUser();
    const org = await createOrg(user.token);
    for (const path of ['/dashboard', '/users', '/organisations', '/subscriptions', '/feature-flags', '/audit-logs', '/system-health']) {
      await api().get(A + path).expect(401);
      const res = await api().get(A + path).set(auth(user.token)).expect(403);
      expect(res.body.code).toBe('SUPERADMIN_REQUIRED');
    }
    // organisation owners are not platform admins
    expect(org.role).toBe('owner');
  });
});

describe('super admin features', () => {
  it('shows platform stats including MRR from real data', async () => {
    const admin = await createUser({ globalRole: 'superadmin' });
    const u = await createUser();
    const o1 = await createOrg(u.token, 'Paid Co');
    await createOrg(u.token, 'Free Co');
    await Organisation.updateOne({ _id: o1.id }, { plan: 'pro', subscriptionStatus: 'active' });
    const res = await api().get(`${A}/dashboard`).set(auth(admin.token)).expect(200);
    expect(res.body.data).toMatchObject({ totalUsers: 2, totalOrganisations: 2, freeOrganisations: 1, paidOrganisations: 1, activeSubscriptions: 1, estimatedMrr: 499 });
    expect(res.body.data.health.database).toBe('connected');
  });

  it('lists users with server-side search, filters and pagination, never exposing secrets', async () => {
    const admin = await createUser({ globalRole: 'superadmin' });
    await createUser({ fullName: 'Searchable Sam' });
    await createUser({ fullName: 'Other Person' });
    const res = await api().get(`${A}/users?search=searchable&limit=5`).set(auth(admin.token)).expect(200);
    expect(res.body.data.items).toHaveLength(1);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|encryptedTwoFactorSecret|isTwoFactorEnabled/);
    const paged = await api().get(`${A}/users?limit=2&page=2&sort=email&order=asc`).set(auth(admin.token)).expect(200);
    expect(paged.body.data.pagination).toMatchObject({ page: 2, limit: 2, total: 3, totalPages: 2 });
    await api().get(`${A}/users?status=weird`).set(auth(admin.token)).expect(422);
    await api().get(`${A}/organisations?plan=pro`).set(auth(admin.token)).expect(200);
  });

  it('suspends a user: sessions are revoked, login and existing tokens stop working; can reactivate', async () => {
    const admin = await createUser({ globalRole: 'superadmin' });
    const target = await createUser();
    await api().patch(`${A}/users/${admin.user._id}/status`).set(auth(admin.token)).send({ isActive: false }).expect(400); // not yourself
    await api().patch(`${A}/users/${target.user._id}/status`).set(auth(admin.token)).send({ isActive: false }).expect(200);
    await api().get('/api/v1/auth/me').set(auth(target.token)).expect(403);
    const login = await api().post('/api/v1/auth/login').send({ email: target.email, password: PASSWORD }).expect(403);
    expect(login.body.code).toBe('ACCOUNT_SUSPENDED');
    const cookie = target.cookies.map((c) => c.split(';')[0]).join('; ');
    const csrf = target.cookies.find((c) => c.startsWith('tf_csrf=')).split(';')[0].split('=')[1];
    await api().post('/api/v1/auth/refresh').set('Cookie', cookie).set('X-CSRF-Token', csrf).expect(401);

    await api().patch(`${A}/users/${target.user._id}/status`).set(auth(admin.token)).send({ isActive: true }).expect(200);
    await api().post('/api/v1/auth/login').send({ email: target.email, password: PASSWORD }).expect(200);
    expect((await User.findById(target.user._id)).isActive).toBe(true);
  });

  it('manages feature flags and audits the changes; flags take effect without redeploying', async () => {
    const admin = await createUser({ globalRole: 'superadmin' });
    const created = await api().post(`${A}/feature-flags`).set(auth(admin.token)).send({ key: 'beta_ui', description: 'Beta', enabled: true, enabledForPlans: ['pro'], rolloutPercentage: 50 }).expect(201);
    await api().post(`${A}/feature-flags`).set(auth(admin.token)).send({ key: 'beta_ui' }).expect(409);
    await api().post(`${A}/feature-flags`).set(auth(admin.token)).send({ key: 'Bad Key!' }).expect(422);
    await api().patch(`${A}/feature-flags/${created.body.data.flag._id}`).set(auth(admin.token)).send({ rolloutPercentage: 120 }).expect(422);
    await api().patch(`${A}/feature-flags/${created.body.data.flag._id}`).set(auth(admin.token)).send({ rolloutPercentage: 100 }).expect(200);

    // toggle audit_logs off and see an org lose access immediately
    const owner = await createUser();
    const org = await createOrg(owner.token);
    await Organisation.updateOne({ _id: org.id }, { plan: 'pro' });
    await api().get(`/api/v1/organisations/${org.id}/audit-logs`).set(auth(owner.token)).expect(200);
    const flag = await FeatureFlag.findOne({ key: 'audit_logs' });
    await api().patch(`${A}/feature-flags/${flag._id}`).set(auth(admin.token)).send({ enabled: false }).expect(200);
    await api().get(`/api/v1/organisations/${org.id}/audit-logs`).set(auth(owner.token)).expect(403);

    const logs = await api().get(`${A}/audit-logs?action=admin.flag_update`).set(auth(admin.token)).expect(200);
    expect(logs.body.data.items.length).toBe(2);
    const range = await api().get(`${A}/audit-logs?from=2999-01-01`).set(auth(admin.token)).expect(200);
    expect(range.body.data.items).toHaveLength(0);
    await api().get(`${A}/audit-logs?from=not-a-date`).set(auth(admin.token)).expect(400);
  });

  it('reports system health and subscriptions', async () => {
    const admin = await createUser({ globalRole: 'superadmin' });
    const u = await createUser();
    await createOrg(u.token);
    const h = await api().get(`${A}/system-health`).set(auth(admin.token)).expect(200);
    expect(h.body.data).toMatchObject({ status: 'ok', database: 'connected' });
    expect(h.body.data.requestCount).toBeGreaterThan(0);
    const s = await api().get(`${A}/subscriptions`).set(auth(admin.token)).expect(200);
    expect(s.body.data.pagination.total).toBe(1);
  });
});

describe('notifications', () => {
  it('lists, counts unread, marks one and all as read, and isolates users', async () => {
    const a = await createUser();
    const b = await createUser();
    await Notification.create([{ userId: a.user._id, title: 'n1' }, { userId: a.user._id, title: 'n2' }, { userId: b.user._id, title: 'other' }]);
    const list = await api().get('/api/v1/notifications').set(auth(a.token)).expect(200);
    expect(list.body.data.unreadCount).toBe(2);
    const id = list.body.data.notifications[0]._id;
    await api().patch(`/api/v1/notifications/${id}/read`).set(auth(a.token)).expect(200);
    await api().patch(`/api/v1/notifications/${id}/read`).set(auth(b.token)).expect(404); // not theirs
    expect((await api().get('/api/v1/notifications').set(auth(a.token))).body.data.unreadCount).toBe(1);
    await api().patch('/api/v1/notifications/read-all').set(auth(a.token)).expect(200);
    expect((await api().get('/api/v1/notifications').set(auth(a.token))).body.data.unreadCount).toBe(0);
    expect((await api().get('/api/v1/notifications').set(auth(b.token))).body.data.unreadCount).toBe(1);
  });
});
