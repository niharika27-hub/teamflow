import mongoose from 'mongoose';
import { Membership, Invitation, User, Task } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { generateToken, hashToken } from '../utils/crypto.js';
import { escapeRegex } from '../utils/pagination.js';
import { audit } from './auditService.js';
import { notify } from './notificationService.js';
import { sendInvitationEmail } from './emailService.js';
import { getPlan } from './planService.js';
import { createWithinLimit, limitError, countPendingInvites } from './usageService.js';

const INVITE_DAYS = 7;
const inviteExpiry = () => new Date(Date.now() + INVITE_DAYS * 86400000);

/** Paginated member list with search + role filter, using an aggregation with $lookup. */
export async function listMembers(orgId, { search, role, skip, limit }) {
  const match = { organisationId: new mongoose.Types.ObjectId(orgId) };
  if (role) match.role = role;
  const pipeline = [
    { $match: match },
    { $lookup: { from: 'users', localField: 'userId', foreignField: '_id', as: 'user' } },
    { $unwind: '$user' },
  ];
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    pipeline.push({ $match: { $or: [{ 'user.fullName': rx }, { 'user.email': rx }] } });
  }
  pipeline.push(
    { $sort: { createdAt: 1 } },
    {
      $facet: {
        items: [
          { $skip: skip }, { $limit: limit },
          { $project: { _id: 0, userId: 1, role: 1, joinedAt: '$acceptedAt', fullName: '$user.fullName', email: '$user.email', avatar: '$user.avatar', isActive: '$user.isActive' } },
        ],
        total: [{ $count: 'n' }],
      },
    }
  );
  const [res] = await Membership.aggregate(pipeline);
  return { items: res.items, total: res.total[0]?.n || 0 };
}

export async function invite(org, inviter, { email, role = 'member' }, actorRole) {
  if (role === 'admin' && actorRole !== 'owner') throw AppError.forbidden('Only the owner can invite admins', 'INSUFFICIENT_ROLE');
  const existingUser = await User.findByEmail(email);
  if (existingUser && (await Membership.exists({ organisationId: org._id, userId: existingUser._id }))) {
    throw AppError.conflict('This person is already a member', 'ALREADY_MEMBER');
  }
  await Invitation.updateMany({ organisationId: org._id, status: 'pending', expiresAt: { $lte: new Date() } }, { status: 'expired' });
  if (await Invitation.exists({ organisationId: org._id, email, status: 'pending' })) {
    throw AppError.conflict('An invitation is already pending for this email', 'ALREADY_INVITED');
  }
  // Soft check: members + pending invitations must fit in the plan (hard check happens on accept).
  const plan = await getPlan(org.plan);
  const [members, pending] = await Promise.all([Membership.countDocuments({ organisationId: org._id }), countPendingInvites(org._id)]);
  if (members + pending >= plan.limits.members) throw limitError('members', plan.limits.members);

  const raw = generateToken();
  const invitation = await Invitation.create({
    organisationId: org._id, email, role, invitedBy: inviter._id, tokenHash: hashToken(raw), expiresAt: inviteExpiry(),
  });
  await sendInvitationEmail({ email, orgName: org.name, inviterName: inviter.fullName, token: raw });
  if (existingUser) {
    await notify({ userId: existingUser._id, organisationId: org._id, type: 'invitation', title: `Invitation to ${org.name}`, message: `${inviter.fullName} invited you to join ${org.name}. Check your email for the link.` });
  }
  await audit({ actorId: inviter._id, organisationId: org._id, action: 'member.invite', resourceType: 'invitation', resourceId: invitation._id, metadata: { email, role } });
  return invitation;
}

export async function listInvitations(orgId, { status, skip, limit }) {
  await Invitation.updateMany({ organisationId: orgId, status: 'pending', expiresAt: { $lte: new Date() } }, { status: 'expired' });
  const filter = { organisationId: orgId };
  if (status) filter.status = status;
  const [items, total] = await Promise.all([
    Invitation.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).populate('invitedBy', 'fullName').lean(),
    Invitation.countDocuments(filter),
  ]);
  return { items, total };
}

export async function listInvitationsForUser(user) {
  const now = new Date();
  await Invitation.updateMany({ email: user.email, status: 'pending', expiresAt: { $lte: now } }, { status: 'expired' });
  const invitations = await Invitation.find({ email: user.email, status: 'pending', expiresAt: { $gt: now } })
    .sort({ createdAt: -1 })
    .populate('organisationId', 'name')
    .populate('invitedBy', 'fullName')
    .lean();
  return invitations
    .filter((invitation) => invitation.organisationId)
    .map((invitation) => ({
      id: invitation._id,
      organisation: invitation.organisationId.name,
      role: invitation.role,
      invitedBy: invitation.invitedBy?.fullName || 'Organisation admin',
      createdAt: invitation.createdAt,
      expiresAt: invitation.expiresAt,
    }));
}

export async function revokeInvitation(org, actor, inviteId) {
  const inv = await Invitation.findOneAndUpdate({ _id: inviteId, organisationId: org._id, status: 'pending' }, { status: 'revoked' }, { returnDocument: 'after' });
  if (!inv) throw AppError.notFound('Pending invitation not found');
  await audit({ actorId: actor._id, organisationId: org._id, action: 'invitation.revoke', resourceType: 'invitation', resourceId: inv._id, metadata: { email: inv.email } });
}

export async function resendInvitation(org, actor, inviteId) {
  const inv = await Invitation.findOne({ _id: inviteId, organisationId: org._id, status: { $in: ['pending', 'expired'] } });
  if (!inv) throw AppError.notFound('Invitation not found');
  const raw = generateToken();
  inv.tokenHash = hashToken(raw);
  inv.expiresAt = inviteExpiry();
  inv.status = 'pending';
  await inv.save();
  await sendInvitationEmail({ email: inv.email, orgName: org.name, inviterName: actor.fullName, token: raw });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'invitation.resend', resourceType: 'invitation', resourceId: inv._id, metadata: { email: inv.email } });
  return inv;
}

async function findInvitationByToken(token) {
  const inv = await Invitation.findOne({ tokenHash: hashToken(token) }).select('+tokenHash').populate('organisationId', 'name plan ownerId');
  if (!inv || !inv.organisationId) throw AppError.notFound('Invitation not found', 'INVITE_INVALID');
  return inv;
}

async function findInvitationForUser(invitationId, user) {
  const inv = await Invitation.findOne({ _id: invitationId, email: user.email }).populate('organisationId', 'name plan ownerId');
  if (!inv || !inv.organisationId) throw AppError.notFound('Invitation not found', 'INVITE_INVALID');
  return inv;
}

/** Public (token holder) preview of an invitation. */
export async function previewInvitation(token) {
  const inv = await findInvitationByToken(token);
  return { email: inv.email, role: inv.role, status: inv.effectiveStatus, organisation: inv.organisationId.name };
}

function assertUsable(inv, user) {
  if (inv.effectiveStatus !== 'pending') throw AppError.badRequest(`This invitation is ${inv.effectiveStatus}`, 'INVITE_NOT_PENDING');
  if (inv.email !== user.email) throw AppError.forbidden('This invitation was sent to a different email address', 'INVITE_EMAIL_MISMATCH');
}

async function completeInvitationAcceptance(inv, user) {
  assertUsable(inv, user);
  const org = inv.organisationId;
  const plan = await getPlan(org.plan);
  // Claim the invitation first so it cannot be used twice, then add the membership within the plan limit.
  const claimed = await Invitation.findOneAndUpdate({ _id: inv._id, status: 'pending' }, { status: 'accepted' });
  if (!claimed) throw AppError.badRequest('This invitation is no longer valid', 'INVITE_NOT_PENDING');
  try {
    await createWithinLimit({
      Model: Membership, countFilter: { organisationId: org._id }, limit: plan.limits.members, resource: 'members',
      data: { organisationId: org._id, userId: user._id, role: inv.role, invitedAt: inv.createdAt },
    });
  } catch (err) {
    await Invitation.updateOne({ _id: inv._id }, { status: 'pending' });
    throw err;
  }
  await audit({ actorId: user._id, organisationId: org._id, action: 'invitation.accept', resourceType: 'invitation', resourceId: inv._id });
  await notify({ userId: inv.invitedBy, organisationId: org._id, type: 'invitation', title: 'Invitation accepted', message: `${user.fullName} joined ${org.name}.` });
  return { organisationId: org._id, name: org.name };
}

export async function acceptInvitation(user, token) {
  return completeInvitationAcceptance(await findInvitationByToken(token), user);
}

export async function acceptInvitationById(user, invitationId) {
  return completeInvitationAcceptance(await findInvitationForUser(invitationId, user), user);
}

async function completeInvitationRejection(inv, user) {
  assertUsable(inv, user);
  const result = await Invitation.updateOne({ _id: inv._id, status: 'pending' }, { status: 'rejected' });
  if (!result.modifiedCount) throw AppError.badRequest('This invitation is no longer valid', 'INVITE_NOT_PENDING');
  await audit({ actorId: user._id, organisationId: inv.organisationId._id, action: 'invitation.reject', resourceType: 'invitation', resourceId: inv._id });
}

export async function rejectInvitation(user, token) {
  return completeInvitationRejection(await findInvitationByToken(token), user);
}

export async function rejectInvitationById(user, invitationId) {
  return completeInvitationRejection(await findInvitationForUser(invitationId, user), user);
}

export async function updateRole(org, actor, targetUserId, role) {
  const target = await Membership.findOne({ organisationId: org._id, userId: targetUserId });
  if (!target) throw AppError.notFound('Member not found');
  if (target.role === 'owner') throw AppError.conflict('The owner cannot be demoted. Transfer ownership first.', 'LAST_OWNER');
  target.role = role;
  await target.save();
  await audit({ actorId: actor._id, organisationId: org._id, action: 'member.role_change', resourceType: 'user', resourceId: targetUserId, metadata: { role } });
  await notify({ userId: targetUserId, organisationId: org._id, type: 'role_changed', title: 'Your role changed', message: `You are now ${role} in ${org.name}.` });
  return target;
}

export async function removeMember(org, actor, actorRole, targetUserId) {
  const target = await Membership.findOne({ organisationId: org._id, userId: targetUserId });
  if (!target) throw AppError.notFound('Member not found');
  if (target.role === 'owner') throw AppError.conflict('The owner cannot be removed. Transfer ownership first.', 'LAST_OWNER');
  const self = String(targetUserId) === String(actor._id);
  if (!self && actorRole === 'admin' && target.role !== 'member') {
    throw AppError.forbidden('Admins can only remove ordinary members', 'INSUFFICIENT_ROLE');
  }
  await Membership.deleteOne({ _id: target._id });
  await Task.updateMany({ organisationId: org._id, assignedTo: targetUserId }, { assignedTo: null });
  await audit({ actorId: actor._id, organisationId: org._id, action: 'member.remove', resourceType: 'user', resourceId: targetUserId });
}
