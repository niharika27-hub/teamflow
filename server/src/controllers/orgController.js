import * as orgs from '../services/orgService.js';
import * as team from '../services/teamService.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok, created, paginated } from '../utils/response.js';
import { parseListQuery } from '../utils/pagination.js';
import { AppError } from '../utils/AppError.js';
import { logoUpload, runUpload, verifyUploadedFile } from '../middleware/upload.js';
import { Membership } from '../models/index.js';
import { listEnabledFeatures } from '../services/planService.js';

const orgView = (org, role) => ({
  id: org._id, name: org.name, slug: org.slug, description: org.description, logo: org.logo, ownerId: org.ownerId,
  plan: org.plan, subscriptionStatus: org.subscriptionStatus, trialEndsAt: org.trialEndsAt, createdAt: org.createdAt, role,
});

export const create = catchAsync(async (req, res) => {
  const org = await orgs.createOrganisation(req.user, req.body);
  created(res, { organisation: orgView(org, 'owner') }, 'Organisation created');
});

export const list = catchAsync(async (req, res) => {
  const items = await orgs.listForUser(req.user._id);
  ok(res, { organisations: items.map((o) => ({ id: o._id, name: o.name, slug: o.slug, logo: o.logo, plan: o.plan, subscriptionStatus: o.subscriptionStatus, ownerId: o.ownerId, role: o.role })) });
});

export const get = catchAsync(async (req, res) => {
  const features = await listEnabledFeatures(req.org);
  ok(res, { organisation: orgView(req.org, req.role), features });
});

export const update = catchAsync(async (req, res) => {
  const org = await orgs.updateOrganisation(req.org, req.user, req.body);
  ok(res, { organisation: orgView(org, req.role) }, 'Organisation updated');
});

export const uploadLogo = catchAsync(async (req, res) => {
  await runUpload(logoUpload, req, res);
  if (!req.file) throw AppError.badRequest('No file uploaded', 'NO_FILE');
  await verifyUploadedFile(req.file);
  const org = await orgs.setLogo(req.org, req.user, req.file.filename);
  ok(res, { organisation: orgView(org, req.role) }, 'Logo updated');
});

export const remove = catchAsync(async (req, res) => {
  await orgs.deleteOrganisation(req.org, req.user);
  ok(res, {}, 'Organisation deleted');
});

export const transfer = catchAsync(async (req, res) => {
  await orgs.transferOwnership(req.org, req.user, req.body.userId);
  ok(res, {}, 'Ownership transferred');
});

export const dashboard = catchAsync(async (req, res) => ok(res, await orgs.dashboard(req.org)));

/* ------------------------------- team ---------------------------------- */

export const members = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query);
  const { items, total } = await team.listMembers(req.org._id, { search: q.search, role: req.query.role, skip: q.skip, limit: q.limit });
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const invite = catchAsync(async (req, res) => {
  const inv = await team.invite(req.org, req.user, req.body, req.role);
  created(res, { invitation: inv }, 'Invitation sent');
});

export const invitations = catchAsync(async (req, res) => {
  const q = parseListQuery(req.query);
  const { items, total } = await team.listInvitations(req.org._id, { status: req.query.status, skip: q.skip, limit: q.limit });
  paginated(res, items, { page: q.page, limit: q.limit, total });
});

export const revokeInvitation = catchAsync(async (req, res) => {
  await team.revokeInvitation(req.org, req.user, req.params.inviteId);
  ok(res, {}, 'Invitation revoked');
});

export const resendInvitation = catchAsync(async (req, res) => {
  const inv = await team.resendInvitation(req.org, req.user, req.params.inviteId);
  ok(res, { invitation: inv }, 'Invitation resent');
});

export const previewInvitation = catchAsync(async (req, res) => ok(res, { invitation: await team.previewInvitation(req.body.token) }));
export const acceptInvitation = catchAsync(async (req, res) => ok(res, await team.acceptInvitation(req.user, req.body.token), 'Invitation accepted'));
export const rejectInvitation = catchAsync(async (req, res) => {
  await team.rejectInvitation(req.user, req.body.token);
  ok(res, {}, 'Invitation rejected');
});
export const receivedInvitations = catchAsync(async (req, res) => ok(res, { invitations: await team.listInvitationsForUser(req.user) }));
export const acceptReceivedInvitation = catchAsync(async (req, res) => ok(res, await team.acceptInvitationById(req.user, req.params.inviteId), 'Invitation accepted'));
export const rejectReceivedInvitation = catchAsync(async (req, res) => {
  await team.rejectInvitationById(req.user, req.params.inviteId);
  ok(res, {}, 'Invitation rejected');
});

export const updateRole = catchAsync(async (req, res) => {
  const m = await team.updateRole(req.org, req.user, req.params.userId, req.body.role);
  ok(res, { member: { userId: m.userId, role: m.role } }, 'Role updated');
});

export const removeMember = catchAsync(async (req, res) => {
  await team.removeMember(req.org, req.user, req.role, req.params.userId);
  ok(res, {}, 'Member removed');
});

export const countMembers = (orgId) => Membership.countDocuments({ organisationId: orgId });
