export const STATUS_LABELS = { todo: 'To Do', in_progress: 'In Progress', in_review: 'In Review', completed: 'Completed' };
export const STATUSES = Object.keys(STATUS_LABELS);
export const PRIORITY_LABELS = { low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent' };
export const PRIORITIES = Object.keys(PRIORITY_LABELS);

export const formatDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  d ? new Date(d).toLocaleDateString('en-IN', opts) : '—';

export const formatDateTime = (d) =>
  d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';

export function timeAgo(d) {
  const s = Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 1000));
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return formatDate(d);
}

// Plan prices are stored in rupees; invoice amounts from Stripe are in the smallest unit (paise).
export const formatRupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
export const formatCurrency = (n, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency.toUpperCase() }).format(Number(n || 0));
export const formatMinor = (n, currency = 'inr') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency.toUpperCase() }).format((n || 0) / 100);

export const formatNumber = (n) => Number(n || 0).toLocaleString('en-IN');

export const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

export const ACTION_LABELS = {
  'user.login': 'logged in',
  'user.register': 'registered',
  'organisation.create': 'created the organisation',
  'organisation.update': 'updated organisation settings',
  'organisation.delete': 'deleted the organisation',
  'organisation.transfer_ownership': 'transferred ownership',
  'member.invite': 'invited a member',
  'member.remove': 'removed a member',
  'member.role_change': 'changed a member role',
  'invitation.accept': 'accepted an invitation',
  'invitation.reject': 'rejected an invitation',
  'invitation.revoke': 'revoked an invitation',
  'invitation.resend': 'resent an invitation',
  'workspace.create': 'created a workspace',
  'workspace.update': 'updated a workspace',
  'workspace.delete': 'deleted a workspace',
  'task.create': 'created a task',
  'task.update': 'updated a task',
  'task.delete': 'deleted a task',
  'task.status_change': 'changed a task status',
  'task.attachment_add': 'attached a file',
  'subscription.upgrade': 'upgraded the subscription',
  'subscription.downgrade': 'downgraded the subscription',
  'subscription.cancel': 'cancelled the subscription',
  'subscription.cancel_scheduled': 'scheduled cancellation',
  'subscription.payment_failed': 'had a payment fail',
};
export const actionLabel = (a) => ACTION_LABELS[a] || a;
