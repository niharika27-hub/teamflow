// Generates docs/postman/TeamFlow.postman_collection.json and the matching environment file.
//   node scripts/generate-postman.mjs
// Run the requests top to bottom: the test scripts save tokens and ids into collection variables.
import fs from 'fs';
import path from 'path';

const out = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../docs/postman');
fs.mkdirSync(out, { recursive: true });

const saveJson = (lines) => ({ listen: 'test', script: { type: 'text/javascript', exec: lines } });
const checkOk = (code = 200) => `pm.test('Status is ${code}', () => pm.response.to.have.status(${code}));`;
const csrfPre = {
  listen: 'prerequest',
  script: { type: 'text/javascript', exec: ["const csrf = pm.collectionVariables.get('csrfToken'); if (csrf) pm.request.headers.upsert({ key: 'X-CSRF-Token', value: csrf });"] },
};
// Reads the tf_csrf cookie value from the Set-Cookie headers of a login / refresh / change-password response.
const saveCsrf = "const sc = pm.response.headers.filter((h) => h.key.toLowerCase() === 'set-cookie').map((h) => h.value).find((v) => v.startsWith('tf_csrf=')); if (sc) pm.collectionVariables.set('csrfToken', sc.split(';')[0].split('=')[1]);";

const R = (name, method, url, { body, auth = true, tests = [], status = 200, pre, shape = true } = {}) => ({
  name,
  event: [saveJson([checkOk(status), ...(shape ? ["pm.test('Standard response shape', () => { const j = pm.response.json(); pm.expect(j).to.have.property('success'); });"] : []), ...tests]), ...(pre ? [pre] : [])],
  request: {
    method,
    header: body ? [{ key: 'Content-Type', value: 'application/json' }] : [],
    ...(auth ? {} : { auth: { type: 'noauth' } }),
    url: { raw: `{{baseUrl}}${url}`, host: ['{{baseUrl}}'], path: url.replace(/^\//, '').split('?')[0].split('/'), query: url.includes('?') ? url.split('?')[1].split('&').map((q) => ({ key: q.split('=')[0], value: q.split('=')[1] })) : undefined },
    ...(body ? { body: { mode: 'raw', raw: JSON.stringify(body, null, 2), options: { raw: { language: 'json' } } } } : {}),
  },
});
const set = (name, expr) => `pm.collectionVariables.set('${name}', ${expr});`;

const folders = [
  ['Auth', [
    R('Register', 'POST', '/api/v1/auth/register', { auth: false, status: 201, pre: { listen: 'prerequest', script: { type: 'text/javascript', exec: ["pm.collectionVariables.set('email', 'postman.' + Date.now() + '@example.com');"] } }, body: { fullName: 'Postman User', email: '{{email}}', password: '{{password}}', confirmPassword: '{{password}}' } }),
    R('Read verification link (dev outbox)', 'GET', '/api/v1/dev/outbox?to={{email}}', { auth: false, tests: ["const link = pm.response.json().data.emails.pop().link; pm.collectionVariables.set('verifyToken', link.match(/token=([a-f0-9]+)/)[1]);"] }),
    R('Verify email', 'POST', '/api/v1/auth/verify-email', { auth: false, body: { token: '{{verifyToken}}' } }),
    R('Login', 'POST', '/api/v1/auth/login', { auth: false, body: { email: '{{email}}', password: '{{password}}' }, tests: [set('accessToken', 'pm.response.json().data.accessToken'), saveCsrf] }),
    R('Request email sign-in code', 'POST', '/api/v1/auth/login/otp/request', { auth: false, body: { email: '{{email}}' } }),
    R('Read sign-in code (dev outbox)', 'GET', '/api/v1/dev/outbox?to={{email}}', { auth: false, tests: ["const email = pm.response.json().data.emails.slice().reverse().find((item) => item.subject === 'Your TeamFlow sign-in code'); pm.expect(email).to.exist; pm.collectionVariables.set('loginOtp', email.text.match(/code is: (\\d{6})/)[1]);"] }),
    R('Verify email sign-in code', 'POST', '/api/v1/auth/login/otp/verify', { auth: false, body: { email: '{{email}}', code: '{{loginOtp}}' }, tests: [set('accessToken', 'pm.response.json().data.accessToken'), saveCsrf] }),
    R('Me', 'GET', '/api/v1/auth/me'),
    R('Refresh (cookie + CSRF header)', 'POST', '/api/v1/auth/refresh', { auth: false, pre: csrfPre, tests: [set('accessToken', 'pm.response.json().data.accessToken'), saveCsrf] }),
    R('Update profile', 'PATCH', '/api/v1/auth/profile', { body: { fullName: 'Postman Renamed' } }),
    R('Change password', 'PATCH', '/api/v1/auth/change-password', { body: { currentPassword: '{{password}}', newPassword: 'NewPassw0rd1' }, tests: [set('accessToken', 'pm.response.json().data.accessToken'), set('password', "'NewPassw0rd1'"), saveCsrf] }),
    R('Forgot password', 'POST', '/api/v1/auth/forgot-password', { auth: false, body: { email: '{{email}}' } }),
    R('List sessions', 'GET', '/api/v1/auth/sessions'),
    R('Logout', 'POST', '/api/v1/auth/logout', { auth: false, pre: csrfPre }),
  ]],
  ['Organisations', [
    R('Create organisation', 'POST', '/api/v1/organisations', { status: 201, body: { name: 'Postman Org', description: 'Created from Postman' }, tests: [set('orgId', 'pm.response.json().data.organisation.id')] }),
    R('List my organisations', 'GET', '/api/v1/organisations'),
    R('Get organisation', 'GET', '/api/v1/organisations/{{orgId}}'),
    R('Update organisation', 'PATCH', '/api/v1/organisations/{{orgId}}', { body: { description: 'Updated' } }),
    R('Dashboard statistics', 'GET', '/api/v1/organisations/{{orgId}}/dashboard'),
    R('Transfer ownership', 'POST', '/api/v1/organisations/{{orgId}}/transfer-ownership', { body: { userId: '{{userId}}' }, status: 400 }),
  ]],
  ['Team', [
    R('List members', 'GET', '/api/v1/organisations/{{orgId}}/members?page=1&limit=10&search=&role='),
    R('Invite member', 'POST', '/api/v1/organisations/{{orgId}}/invitations', { status: 201, body: { email: 'invitee@example.com', role: 'member' }, tests: [set('inviteId', 'pm.response.json().data.invitation._id')] }),
    R('List invitations', 'GET', '/api/v1/organisations/{{orgId}}/invitations?status=pending'),
    R('Resend invitation', 'POST', '/api/v1/organisations/{{orgId}}/invitations/{{inviteId}}/resend'),
    R('Cancel invitation', 'DELETE', '/api/v1/organisations/{{orgId}}/invitations/{{inviteId}}'),
    R('Accept invitation', 'POST', '/api/v1/invitations/accept', { body: { token: '{{inviteToken}}' }, status: 404 }),
    R('Reject invitation', 'POST', '/api/v1/invitations/reject', { body: { token: '{{inviteToken}}' }, status: 404 }),
    R('Change member role', 'PATCH', '/api/v1/organisations/{{orgId}}/members/{{userId}}/role', { body: { role: 'admin' }, status: 404 }),
    R('Remove member', 'DELETE', '/api/v1/organisations/{{orgId}}/members/{{userId}}', { status: 404 }),
  ]],
  ['Workspaces & tasks', [
    R('Create workspace', 'POST', '/api/v1/organisations/{{orgId}}/workspaces', { status: 201, body: { name: 'Postman Workspace' }, tests: [set('workspaceId', 'pm.response.json().data.workspace._id')] }),
    R('List workspaces', 'GET', '/api/v1/organisations/{{orgId}}/workspaces?page=1&limit=10&search=&sort=createdAt&order=desc'),
    R('Get workspace', 'GET', '/api/v1/workspaces/{{workspaceId}}'),
    R('Update workspace', 'PATCH', '/api/v1/workspaces/{{workspaceId}}', { body: { description: 'Edited' } }),
    R('Create task', 'POST', '/api/v1/workspaces/{{workspaceId}}/tasks', { status: 201, body: { title: 'Write tests', priority: 'high', dueDate: '2030-01-01' }, tests: [set('taskId', 'pm.response.json().data.task._id')] }),
    R('List tasks (filters)', 'GET', '/api/v1/workspaces/{{workspaceId}}/tasks?status=todo&priority=high&search=tests&page=1&limit=10'),
    R('Get task', 'GET', '/api/v1/tasks/{{taskId}}'),
    R('Update task', 'PATCH', '/api/v1/tasks/{{taskId}}', { body: { title: 'Write more tests' } }),
    R('Move task (Kanban status)', 'PATCH', '/api/v1/tasks/{{taskId}}/status', { body: { status: 'in_progress' } }),
    R('Delete task', 'DELETE', '/api/v1/tasks/{{taskId}}'),
    R('Delete workspace', 'DELETE', '/api/v1/workspaces/{{workspaceId}}'),
  ]],
  ['Billing & usage', [
    R('List plans (public)', 'GET', '/api/v1/plans', { auth: false }),
    R('Subscription status', 'GET', '/api/v1/organisations/{{orgId}}/subscription'),
    R('Audit logs (403 on Free plan: feature gating)', 'GET', '/api/v1/organisations/{{orgId}}/audit-logs', { status: 403 }),
    R('Checkout Pro (Stripe URL, or dev simulator)', 'POST', '/api/v1/organisations/{{orgId}}/billing/checkout', { body: { plan: 'pro' } }),
    R('Audit logs (allowed on Pro)', 'GET', '/api/v1/organisations/{{orgId}}/audit-logs?action=organisation.create&from=2026-01-01'),
    R('Start Business trial', 'POST', '/api/v1/organisations/{{orgId}}/billing/checkout', { body: { plan: 'business', trial: true } }),
    R('Customer portal (needs a Stripe customer: 400 in simulator)', 'POST', '/api/v1/organisations/{{orgId}}/billing/portal', { status: 400 }),
    R('Invoices', 'GET', '/api/v1/organisations/{{orgId}}/invoices'),
    R('Usage', 'GET', '/api/v1/organisations/{{orgId}}/usage'),
    R('Cancel subscription', 'POST', '/api/v1/organisations/{{orgId}}/billing/cancel'),
  ]],
  ['Notifications', [
    R('List notifications', 'GET', '/api/v1/notifications'),
    R('Mark all as read', 'PATCH', '/api/v1/notifications/read-all'),
  ]],
  ['Admin (super admin only)', [
    R('Dashboard', 'GET', '/api/v1/admin/dashboard', { status: 403 }),
    R('Users', 'GET', '/api/v1/admin/users?page=1&limit=10&search=', { status: 403 }),
    R('Organisations', 'GET', '/api/v1/admin/organisations?plan=pro', { status: 403 }),
    R('Subscriptions', 'GET', '/api/v1/admin/subscriptions', { status: 403 }),
    R('Feature flags', 'GET', '/api/v1/admin/feature-flags', { status: 403 }),
    R('Create feature flag', 'POST', '/api/v1/admin/feature-flags', { status: 403, body: { key: 'beta_reports', enabled: true, enabledForPlans: ['pro'], rolloutPercentage: 50 } }),
    R('Audit logs', 'GET', '/api/v1/admin/audit-logs', { status: 403 }),
    R('System health', 'GET', '/api/v1/admin/system-health', { status: 403 }),
  ]],
  ['Cleanup', [
    R('Delete organisation', 'DELETE', '/api/v1/organisations/{{orgId}}'),
  ]],
  ['System', [
    R('Liveness', 'GET', '/healthz', { auth: false, shape: false }),
    R('Readiness', 'GET', '/readyz', { auth: false, shape: false }),
  ]],
];

const collection = {
  info: {
    name: 'TeamFlow API',
    description: 'Run top to bottom. Admin requests return 403 unless accessToken belongs to a super admin (seed: superadmin@teamflow.dev). Requests whose expected status is not 200 are marked in their name or description.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{accessToken}}', type: 'string' }] },
  variable: [
    { key: 'baseUrl', value: 'http://localhost:5000' },
    { key: 'email', value: 'postman.user@example.com' },
    { key: 'password', value: 'Passw0rdTest' },
    { key: 'accessToken', value: '' }, { key: 'orgId', value: '' }, { key: 'workspaceId', value: '' }, { key: 'taskId', value: '' },
    { key: 'inviteId', value: '' }, { key: 'inviteToken', value: 'replace-with-token-from-invitation-email' }, { key: 'userId', value: '000000000000000000000000' }, { key: 'verifyToken', value: '' }, { key: 'loginOtp', value: '' }, { key: 'csrfToken', value: '' },
  ],
  item: folders.map(([name, item]) => ({ name, item })),
};

fs.writeFileSync(path.join(out, 'TeamFlow.postman_collection.json'), `${JSON.stringify(collection, null, 2)}\n`);
fs.writeFileSync(path.join(out, 'TeamFlow.postman_environment.json'), `${JSON.stringify({ name: 'TeamFlow local', values: [{ key: 'baseUrl', value: 'http://localhost:5000', enabled: true }], _postman_variable_scope: 'environment' }, null, 2)}\n`);
console.log(`Wrote ${folders.reduce((n, f) => n + f[1].length, 0)} requests to ${out}`);
