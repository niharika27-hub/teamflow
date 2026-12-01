import { api, auth, startDb, stopDb, resetDb, createUser, createOrg, addMember, uniqueEmail } from './helpers.js';
import { outbox } from '../src/services/emailService.js';
import { Membership, Invitation, AuditLog, Notification } from '../src/models/index.js';

beforeAll(startDb);
afterAll(stopDb);
beforeEach(resetDb);

const O = '/api/v1/organisations';

describe('organisation CRUD', () => {
  it('creates an organisation with a unique slug and owner membership', async () => {
    const u = await createUser();
    const a = await createOrg(u.token, 'Acme Inc');
    const b = await createOrg(u.token, 'Acme Inc');
    expect(a.slug).toBe('acme-inc');
    expect(b.slug).toBe('acme-inc-2');
    expect(a.role).toBe('owner');
    expect(await Membership.countDocuments({ userId: u.user._id, role: 'owner' })).toBe(2);
    expect(await AuditLog.countDocuments({ action: 'organisation.create' })).toBe(2);
  });

  it('validates input and requires authentication', async () => {
    const u = await createUser();
    await api().post(O).send({ name: 'No auth' }).expect(401);
    const res = await api().post(O).set(auth(u.token)).send({ name: 'x' }).expect(422);
    expect(res.body.errors[0].field).toBe('name');
  });

  it('lists only the organisations the user belongs to and supports switching', async () => {
    const a = await createUser();
    const b = await createUser();
    await createOrg(a.token, 'Alpha');
    await createOrg(b.token, 'Beta');
    const res = await api().get(O).set(auth(a.token)).expect(200);
    expect(res.body.data.organisations.map((o) => o.name)).toEqual(['Alpha']);
  });

  it('lets an owner edit and delete; deletion cascades', async () => {
    const u = await createUser();
    const org = await createOrg(u.token);
    await api().patch(`${O}/${org.id}`).set(auth(u.token)).send({ name: 'Renamed', description: 'hello' }).expect(200);
    const ws = await api().post(`${O}/${org.id}/workspaces`).set(auth(u.token)).send({ name: 'Space' }).expect(201);
    await api().post(`/api/v1/workspaces/${ws.body.data.workspace._id}/tasks`).set(auth(u.token)).send({ title: 'T' }).expect(201);
    await api().delete(`${O}/${org.id}`).set(auth(u.token)).expect(200);
    await api().get(`${O}/${org.id}`).set(auth(u.token)).expect(404);
    expect(await Membership.countDocuments({ organisationId: org.id })).toBe(0);
  });
});

describe('cross-organisation isolation', () => {
  it('hides other organisations and their resources from non-members (404)', async () => {
    const a = await createUser();
    const b = await createUser();
    const orgA = await createOrg(a.token, 'Alpha');
    await createOrg(b.token, 'Beta');
    const ws = await api().post(`${O}/${orgA.id}/workspaces`).set(auth(a.token)).send({ name: 'Secret' }).expect(201);
    const wsId = ws.body.data.workspace._id;
    const task = await api().post(`/api/v1/workspaces/${wsId}/tasks`).set(auth(a.token)).send({ title: 'Private' }).expect(201);
    const taskId = task.body.data.task._id;

    // User B changes ids in URLs: nothing of org A is reachable.
    await api().get(`${O}/${orgA.id}`).set(auth(b.token)).expect(404);
    await api().get(`${O}/${orgA.id}/members`).set(auth(b.token)).expect(404);
    await api().get(`${O}/${orgA.id}/dashboard`).set(auth(b.token)).expect(404);
    await api().get(`${O}/${orgA.id}/workspaces`).set(auth(b.token)).expect(404);
    await api().post(`${O}/${orgA.id}/workspaces`).set(auth(b.token)).send({ name: 'hack' }).expect(404);
    await api().get(`/api/v1/workspaces/${wsId}`).set(auth(b.token)).expect(404);
    await api().get(`/api/v1/workspaces/${wsId}/tasks`).set(auth(b.token)).expect(404);
    await api().get(`/api/v1/tasks/${taskId}`).set(auth(b.token)).expect(404);
    await api().patch(`/api/v1/tasks/${taskId}`).set(auth(b.token)).send({ title: 'pwned' }).expect(404);
    await api().delete(`/api/v1/tasks/${taskId}`).set(auth(b.token)).expect(404);
    await api().delete(`${O}/${orgA.id}`).set(auth(b.token)).expect(404);
  });

  it('rejects malformed ids with 400', async () => {
    const u = await createUser();
    await api().get(`${O}/not-an-id`).set(auth(u.token)).expect(400);
  });
});

describe('invitations & team management', () => {
  it('lists invitations for the signed-in email and lets invitees join or decline by invitation id', async () => {
    const owner = await createUser({ fullName: 'Olivia Owner' });
    const guest = await createUser({ fullName: 'Gus Guest' });
    const otherGuest = await createUser({ fullName: 'Other Guest' });
    const alpha = await createOrg(owner.token, 'Alpha Org');
    const beta = await createOrg(owner.token, 'Beta Org');

    const alphaInvite = await api().post(`${O}/${alpha.id}/invitations`).set(auth(owner.token)).send({ email: guest.email }).expect(201);
    const betaInvite = await api().post(`${O}/${beta.id}/invitations`).set(auth(owner.token)).send({ email: guest.email, role: 'admin' }).expect(201);
    const otherInvite = await api().post(`${O}/${alpha.id}/invitations`).set(auth(owner.token)).send({ email: otherGuest.email }).expect(201);

    await api().get('/api/v1/invitations/received').expect(401);
    const received = await api().get('/api/v1/invitations/received').set(auth(guest.token)).expect(200);
    expect(received.body.data.invitations.map((inv) => inv.organisation)).toEqual(['Beta Org', 'Alpha Org']);
    expect(received.body.data.invitations[0]).toMatchObject({ role: 'admin', invitedBy: 'Olivia Owner' });
    expect(JSON.stringify(received.body.data.invitations)).not.toContain('tokenHash');
    expect((await api().get('/api/v1/invitations/received').set(auth(otherGuest.token)).expect(200)).body.data.invitations)
      .toHaveLength(1);

    await api().post(`/api/v1/invitations/${otherInvite.body.data.invitation._id}/accept`).set(auth(guest.token)).expect(404);
    await api().post(`/api/v1/invitations/${alphaInvite.body.data.invitation._id}/accept`).set(auth(guest.token)).expect(200);
    const remaining = await api().get('/api/v1/invitations/received').set(auth(guest.token)).expect(200);
    expect(remaining.body.data.invitations.map((inv) => inv.organisation)).toEqual(['Beta Org']);

    await api().post(`/api/v1/invitations/${betaInvite.body.data.invitation._id}/reject`).set(auth(guest.token)).expect(200);
    expect((await api().get('/api/v1/invitations/received').set(auth(guest.token)).expect(200)).body.data.invitations)
      .toHaveLength(0);
  });

  it('invites by email, accepts with a single-use token and updates the member list', async () => {
    const owner = await createUser({ fullName: 'Olivia Owner' });
    const guest = await createUser({ fullName: 'Gus Guest' });
    const org = await createOrg(owner.token);

    const inv = await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: guest.email, role: 'member' }).expect(201);
    expect(inv.body.data.invitation.tokenHash).toBeUndefined(); // token hash is never returned
    const token = new URL(outbox.filter((m) => m.to === guest.email).pop().link).searchParams.get('token');

    // The invited person gets an in-app notification.
    expect(await Notification.countDocuments({ userId: guest.user._id, type: 'invitation' })).toBe(1);

    await api().post('/api/v1/invitations/accept').set(auth(guest.token)).send({ token }).expect(200);
    await api().post('/api/v1/invitations/accept').set(auth(guest.token)).send({ token }).expect(400); // already used

    const members = await api().get(`${O}/${org.id}/members`).set(auth(owner.token)).expect(200);
    expect(members.body.data.pagination).toMatchObject({ page: 1, limit: 10, total: 2, totalPages: 1 });
    expect(members.body.data.items.map((m) => m.role).sort()).toEqual(['member', 'owner']);
  });

  it('refuses an invitation accepted by a different email', async () => {
    const owner = await createUser();
    const invitee = await createUser();
    const stranger = await createUser();
    const org = await createOrg(owner.token);
    await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: invitee.email }).expect(201);
    const token = new URL(outbox.filter((m) => m.to === invitee.email).pop().link).searchParams.get('token');
    const res = await api().post('/api/v1/invitations/accept').set(auth(stranger.token)).send({ token }).expect(403);
    expect(res.body.code).toBe('INVITE_EMAIL_MISMATCH');
  });

  it('supports reject, revoke, resend and expiry', async () => {
    const owner = await createUser();
    const g1 = await createUser();
    const org = await createOrg(owner.token);

    // reject
    await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: g1.email }).expect(201);
    let token = new URL(outbox.at(-1).link).searchParams.get('token');
    await api().post('/api/v1/invitations/reject').set(auth(g1.token)).send({ token }).expect(200);

    // duplicate pending invite blocked, revoke, re-invite
    const inv = await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: g1.email }).expect(201);
    await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: g1.email }).expect(409);
    await api().delete(`${O}/${org.id}/invitations/${inv.body.data.invitation._id}`).set(auth(owner.token)).expect(200);

    // expiry: an old invitation cannot be accepted, but can be resent
    const again = await api().post(`${O}/${org.id}/invitations`).set(auth(owner.token)).send({ email: g1.email }).expect(201);
    token = new URL(outbox.at(-1).link).searchParams.get('token');
    await Invitation.updateOne({ _id: again.body.data.invitation._id }, { expiresAt: new Date(Date.now() - 1000) });
    await api().post('/api/v1/invitations/accept').set(auth(g1.token)).send({ token }).expect(400);
    const list = await api().get(`${O}/${org.id}/invitations?status=expired`).set(auth(owner.token)).expect(200);
    expect(list.body.data.items).toHaveLength(1);
    await api().post(`${O}/${org.id}/invitations/${again.body.data.invitation._id}/resend`).set(auth(owner.token)).expect(200);
    token = new URL(outbox.at(-1).link).searchParams.get('token');
    await api().post('/api/v1/invitations/accept').set(auth(g1.token)).send({ token }).expect(200);
  });

  it('searches, filters by role and paginates members', async () => {
    const owner = await createUser({ fullName: 'Olivia Owner' });
    const org = await createOrg(owner.token);
    await api().patch(`/api/v1/admin/dummy`).expect(401); // sanity: admin routes are protected
    // upgrade org so it can hold more than 3 members
    const { Organisation } = await import('../src/models/index.js');
    await Organisation.updateOne({ _id: org.id }, { plan: 'pro' });
    const m1 = await createUser({ fullName: 'Zed Zebra' });
    const m2 = await createUser({ fullName: 'Amy Admin' });
    await addMember(owner.token, org.id, m1, 'member');
    await addMember(owner.token, org.id, m2, 'admin');

    const byName = await api().get(`${O}/${org.id}/members?search=zebra`).set(auth(owner.token)).expect(200);
    expect(byName.body.data.items).toHaveLength(1);
    const byRole = await api().get(`${O}/${org.id}/members?role=admin`).set(auth(owner.token)).expect(200);
    expect(byRole.body.data.items[0].fullName).toBe('Amy Admin');
    const page = await api().get(`${O}/${org.id}/members?limit=2&page=2`).set(auth(owner.token)).expect(200);
    expect(page.body.data.items).toHaveLength(1);
    expect(page.body.data.pagination.totalPages).toBe(2);
    await api().get(`${O}/${org.id}/members?evil=1`).set(auth(owner.token)).expect(400); // unknown query param
    // Empty filter values (what browsers and Postman send for blank fields) mean "no filter", not a validation error
    const blank = await api().get(`${O}/${org.id}/members?search=&role=&order=`).set(auth(owner.token)).expect(200);
    expect(blank.body.data.pagination.total).toBe(3);
  });
});

describe('role-based authorisation', () => {
  async function setup() {
    const owner = await createUser();
    const admin = await createUser();
    const member = await createUser();
    const org = await createOrg(owner.token);
    await addMember(owner.token, org.id, admin, 'admin');
    await addMember(owner.token, org.id, member, 'member');
    return { owner, admin, member, org };
  }

  it('members cannot manage the team, workspaces or settings', async () => {
    const { member, org } = await setup();
    await api().patch(`${O}/${org.id}`).set(auth(member.token)).send({ name: 'Hack' }).expect(403);
    await api().post(`${O}/${org.id}/invitations`).set(auth(member.token)).send({ email: uniqueEmail() }).expect(403);
    await api().post(`${O}/${org.id}/workspaces`).set(auth(member.token)).send({ name: 'Nope' }).expect(403);
    await api().delete(`${O}/${org.id}`).set(auth(member.token)).expect(403);
    await api().get(`${O}/${org.id}/usage`).set(auth(member.token)).expect(403);
    // but members can still view the org
    await api().get(`${O}/${org.id}`).set(auth(member.token)).expect(200);
  });

  it('admins manage members but cannot delete, transfer, change roles or touch billing', async () => {
    const { admin, member, owner, org } = await setup();
    await api().patch(`${O}/${org.id}`).set(auth(admin.token)).send({ description: 'ok' }).expect(200);
    await api().post(`${O}/${org.id}/workspaces`).set(auth(admin.token)).send({ name: 'Admin WS' }).expect(201);
    await api().delete(`${O}/${org.id}`).set(auth(admin.token)).expect(403);
    await api().post(`${O}/${org.id}/transfer-ownership`).set(auth(admin.token)).send({ userId: String(member.user._id) }).expect(403);
    await api().patch(`${O}/${org.id}/members/${member.user._id}/role`).set(auth(admin.token)).send({ role: 'admin' }).expect(403);
    await api().post(`${O}/${org.id}/billing/checkout`).set(auth(admin.token)).send({ plan: 'pro' }).expect(403);
    await api().get(`${O}/${org.id}/invoices`).set(auth(admin.token)).expect(403);
    // admin cannot invite another admin, nor remove an admin/owner
    await api().post(`${O}/${org.id}/invitations`).set(auth(admin.token)).send({ email: uniqueEmail(), role: 'admin' }).expect(403);
    await api().delete(`${O}/${org.id}/members/${owner.user._id}`).set(auth(admin.token)).expect(409);
    // admin can remove an ordinary member
    await api().delete(`${O}/${org.id}/members/${member.user._id}`).set(auth(admin.token)).expect(200);
  });

  it('owner changes roles; notifications and audit entries are written', async () => {
    const { owner, member, org } = await setup();
    await api().patch(`${O}/${org.id}/members/${member.user._id}/role`).set(auth(owner.token)).send({ role: 'admin' }).expect(200);
    expect(await Notification.countDocuments({ userId: member.user._id, type: 'role_changed' })).toBe(1);
    expect(await AuditLog.countDocuments({ action: 'member.role_change' })).toBe(1);
    await api().patch(`${O}/${org.id}/members/${member.user._id}/role`).set(auth(owner.token)).send({ role: 'owner' }).expect(422);
  });

  it('the last owner cannot be removed or demoted until ownership is transferred', async () => {
    const { owner, admin, org } = await setup();
    const r1 = await api().delete(`${O}/${org.id}/members/${owner.user._id}`).set(auth(owner.token)).expect(409);
    expect(r1.body.code).toBe('LAST_OWNER');
    await api().patch(`${O}/${org.id}/members/${owner.user._id}/role`).set(auth(owner.token)).send({ role: 'member' }).expect(409);

    await api().post(`${O}/${org.id}/transfer-ownership`).set(auth(owner.token)).send({ userId: String(admin.user._id) }).expect(200);
    const roles = Object.fromEntries((await Membership.find({ organisationId: org.id })).map((m) => [String(m.userId), m.role]));
    expect(roles[String(admin.user._id)]).toBe('owner');
    expect(roles[String(owner.user._id)]).toBe('admin');
    // old owner can no longer delete the org; new owner can
    await api().delete(`${O}/${org.id}`).set(auth(owner.token)).expect(403);
    await api().delete(`${O}/${org.id}`).set(auth(admin.token)).expect(200);
  });
});
