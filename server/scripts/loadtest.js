// Controlled load test with autocannon. Prepares its own isolated data (a new user + Business-plan organisation
// with 60 tasks) through the public API, then measures read endpoints and a write endpoint.
//
//   Start the API with a relaxed per-IP limit and the dev billing simulator:
//     GLOBAL_RATE_LIMIT_MAX=1000000 BILLING_SIMULATION=true npm start
//   Then:  npm run loadtest            (BASE_URL, DURATION, CONNECTIONS can be overridden)
import autocannon from 'autocannon';

const BASE = process.env.BASE_URL || 'http://localhost:5000';
const API = `${BASE}/api/v1`;
const DURATION = Number(process.env.DURATION || 10);
const CONNECTIONS = Number(process.env.CONNECTIONS || 20);
const PASSWORD = 'LoadTest1Pass';
const email = `loadtest.${Date.now()}@example.com`;

const call = async (path, { method = 'GET', body, token } = {}) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${json.message}`);
  return json.data;
};

async function prepare() {
  await call('/auth/register', { method: 'POST', body: { fullName: 'Load Test', email, password: PASSWORD, confirmPassword: PASSWORD } });
  const mail = await (await fetch(`${API}/dev/outbox?to=${encodeURIComponent(email)}`)).json();
  const token = new URL(mail.data.emails.at(-1).link).searchParams.get('token');
  await call('/auth/verify-email', { method: 'POST', body: { token } });
  const { accessToken } = await call('/auth/login', { method: 'POST', body: { email, password: PASSWORD } });
  const { organisation } = await call('/organisations', { method: 'POST', token: accessToken, body: { name: 'Load Org' } });
  await call(`/organisations/${organisation.id}/billing/checkout`, { method: 'POST', token: accessToken, body: { plan: 'business' } });
  const { workspace } = await call(`/organisations/${organisation.id}/workspaces`, { method: 'POST', token: accessToken, body: { name: 'Load WS' } });
  for (let i = 0; i < 60; i += 1) {
     
    await call(`/workspaces/${workspace._id}/tasks`, { method: 'POST', token: accessToken, body: { title: `Task ${i}`, priority: ['low', 'medium', 'high', 'urgent'][i % 4] } });
  }
  return { token: accessToken, orgId: organisation.id, wsId: workspace._id };
}

const run = (title, opts) => new Promise((resolve, reject) => {
  autocannon({ connections: CONNECTIONS, duration: DURATION, ...opts, title }, (err, r) => (err ? reject(err) : resolve(r)));
});

const row = (name, r) => ({
  endpoint: name,
  'req/s': Math.round(r.requests.average),
  'p50 ms': r.latency.p50,
  'p90 ms': r.latency.p90,
  'p97.5 ms': r.latency.p97_5, // autocannon has no p95; p97.5 is an upper bound for it
  'p99 ms': r.latency.p99,
  'max ms': r.latency.max,
  '2xx': r['2xx'],
  'non-2xx': r.non2xx,
  errors: r.errors,
  timeouts: r.timeouts,
});

const { token, orgId, wsId } = await prepare();
const headers = { Authorization: `Bearer ${token}` };
console.log(`Prepared org ${orgId}. ${CONNECTIONS} connections x ${DURATION}s per scenario against ${BASE}\n`);

const scenarios = [
  ['GET /healthz', { url: `${BASE}/healthz` }],
  ['GET workspaces (list)', { url: `${API}/organisations/${orgId}/workspaces?limit=10`, headers }],
  ['GET tasks (list, 50)', { url: `${API}/workspaces/${wsId}/tasks?limit=50`, headers }],
  ['GET dashboard (aggregations)', { url: `${API}/organisations/${orgId}/dashboard`, headers }],
  ['GET members (aggregation)', { url: `${API}/organisations/${orgId}/members`, headers }],
  ['PATCH task status (write)', { url: `${API}/tasks/PLACEHOLDER/status`, method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'in_progress' }) }],
];

// Use a real task id for the write scenario
const { items } = await call(`/workspaces/${wsId}/tasks?limit=1`, { token });
scenarios[5][1].url = `${API}/tasks/${items[0]._id}/status`;

const results = [];
for (const [name, opts] of scenarios) {
   
  results.push(row(name, await run(name, opts)));
}
console.table(results);
const bad = results.filter((r) => r.errors || r.timeouts || r['non-2xx']);
console.log(bad.length ? 'Some requests failed - see the non-2xx / errors columns.' : 'All requests succeeded (2xx).');
