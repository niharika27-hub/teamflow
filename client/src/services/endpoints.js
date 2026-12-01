// Thin, named wrappers around the REST endpoints so pages never build URLs by hand.
import { api } from './api.js';

export const authApi = {
  register: (b) => api.post('/auth/register', b, { auth: false }),
  devOutbox: (email) => api.get('/dev/outbox', { to: email }, { auth: false }),
  login: (b) => api.post('/auth/login', b, { auth: false }),
  requestLoginOtp: (email) => api.post('/auth/login/otp/request', { email }, { auth: false }),
  verifyLoginOtp: (b) => api.post('/auth/login/otp/verify', b, { auth: false }),
  logout: () => api.post('/auth/logout', {}, { headers: { 'X-CSRF-Token': document.cookie.split('; ').find((c) => c.startsWith('tf_csrf='))?.split('=')[1] || '' } }),
  verifyEmail: (token) => api.post('/auth/verify-email', { token }, { auth: false }),
  resendVerification: (email) => api.post('/auth/resend-verification', { email }, { auth: false }),
  forgot: (email) => api.post('/auth/forgot-password', { email }, { auth: false }),
  reset: (b) => api.post('/auth/reset-password', b, { auth: false }),
  me: () => api.get('/auth/me'),
  updateProfile: (b) => api.patch('/auth/profile', b),
  uploadAvatar: (file) => api.upload('/auth/avatar', file),
  changePassword: (b) => api.patch('/auth/change-password', b),
  sessions: () => api.get('/auth/sessions'),
  revokeSession: (id) => api.delete(`/auth/sessions/${id}`),
};

export const orgApi = {
  list: () => api.get('/organisations'),
  create: (b) => api.post('/organisations', b),
  get: (id) => api.get(`/organisations/${id}`),
  update: (id, b) => api.patch(`/organisations/${id}`, b),
  uploadLogo: (id, file) => api.upload(`/organisations/${id}/logo`, file),
  remove: (id) => api.delete(`/organisations/${id}`),
  transfer: (id, userId) => api.post(`/organisations/${id}/transfer-ownership`, { userId }),
  dashboard: (id) => api.get(`/organisations/${id}/dashboard`),
  members: (id, params) => api.get(`/organisations/${id}/members`, params),
  invite: (id, b) => api.post(`/organisations/${id}/invitations`, b),
  invitations: (id, params) => api.get(`/organisations/${id}/invitations`, params),
  revokeInvite: (id, inviteId) => api.delete(`/organisations/${id}/invitations/${inviteId}`),
  resendInvite: (id, inviteId) => api.post(`/organisations/${id}/invitations/${inviteId}/resend`),
  setRole: (id, userId, role) => api.patch(`/organisations/${id}/members/${userId}/role`, { role }),
  removeMember: (id, userId) => api.delete(`/organisations/${id}/members/${userId}`),
  previewInvite: (token) => api.post('/invitations/preview', { token }, { auth: false }),
  acceptInvite: (token) => api.post('/invitations/accept', { token }),
  rejectInvite: (token) => api.post('/invitations/reject', { token }),
  receivedInvitations: () => api.get('/invitations/received'),
  acceptReceivedInvitation: (id) => api.post(`/invitations/${id}/accept`),
  rejectReceivedInvitation: (id) => api.post(`/invitations/${id}/reject`),
  auditLogs: (id, params) => api.get(`/organisations/${id}/audit-logs`, params),
  exportTasks: (id) => api.download(`/organisations/${id}/export/tasks`, 'tasks.csv'),
  exportUsage: (id) => api.download(`/organisations/${id}/usage/export`, 'usage.csv'),
};

export const workApi = {
  workspaces: (orgId, params) => api.get(`/organisations/${orgId}/workspaces`, params),
  createWorkspace: (orgId, b) => api.post(`/organisations/${orgId}/workspaces`, b),
  workspace: (id) => api.get(`/workspaces/${id}`),
  updateWorkspace: (id, b) => api.patch(`/workspaces/${id}`, b),
  deleteWorkspace: (id) => api.delete(`/workspaces/${id}`),
  tasks: (wsId, params) => api.get(`/workspaces/${wsId}/tasks`, params),
  orgTasks: (orgId, params) => api.get(`/organisations/${orgId}/tasks`, params),
  createTask: (wsId, b) => api.post(`/workspaces/${wsId}/tasks`, b),
  updateTask: (id, b) => api.patch(`/tasks/${id}`, b),
  setStatus: (id, status) => api.patch(`/tasks/${id}/status`, { status }),
  deleteTask: (id) => api.delete(`/tasks/${id}`),
  attach: (id, file) => api.upload(`/tasks/${id}/attachments`, file),
  downloadAttachment: (taskId, att) => api.download(`/tasks/${taskId}/attachments/${att._id}`, att.originalName),
  deleteAttachment: (taskId, attId) => api.delete(`/tasks/${taskId}/attachments/${attId}`),
};

export const billingApi = {
  plans: () => api.get('/plans', undefined, { auth: false }),
  subscription: (orgId) => api.get(`/organisations/${orgId}/subscription`),
  invoices: (orgId) => api.get(`/organisations/${orgId}/invoices`),
  checkout: (orgId, b) => api.post(`/organisations/${orgId}/billing/checkout`, b),
  completePaypal: (orgId, b) => api.post(`/organisations/${orgId}/billing/paypal/complete`, b),
  portal: (orgId) => api.post(`/organisations/${orgId}/billing/portal`),
  cancel: (orgId) => api.post(`/organisations/${orgId}/billing/cancel`),
  usage: (orgId) => api.get(`/organisations/${orgId}/usage`),
};

export const notificationApi = {
  list: () => api.get('/notifications'),
  read: (id) => api.patch(`/notifications/${id}/read`),
  readAll: () => api.patch('/notifications/read-all'),
};

export const adminApi = {
  dashboard: () => api.get('/admin/dashboard'),
  users: (p) => api.get('/admin/users', p),
  setUserStatus: (id, isActive) => api.patch(`/admin/users/${id}/status`, { isActive }),
  organisations: (p) => api.get('/admin/organisations', p),
  subscriptions: (p) => api.get('/admin/subscriptions', p),
  flags: () => api.get('/admin/feature-flags'),
  createFlag: (b) => api.post('/admin/feature-flags', b),
  updateFlag: (id, b) => api.patch(`/admin/feature-flags/${id}`, b),
  auditLogs: (p) => api.get('/admin/audit-logs', p),
  health: () => api.get('/admin/system-health'),
};
