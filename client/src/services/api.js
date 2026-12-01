// Single place that talks to the REST API.
// - The access token lives only in memory (never localStorage), so XSS cannot steal a long-lived credential.
// - On a 401 the client silently calls /auth/refresh (HttpOnly cookie + CSRF header) once and retries.
const BASE = import.meta.env.VITE_API_URL || '/api/v1';

export class ApiError extends Error {
  constructor(message, status, code, errors = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.errors = errors;
  }
  /** True when the server blocked an action because of the subscription plan. */
  get isPlanLimit() {
    return ['PLAN_LIMIT_REACHED', 'API_QUOTA_EXCEEDED', 'FEATURE_UNAVAILABLE'].includes(this.code);
  }
}

let accessToken = null;
let refreshPromise = null;
let onAuthFailure = () => {};

export const setAccessToken = (t) => { accessToken = t; };
export const getAccessToken = () => accessToken;
export const setAuthFailureHandler = (fn) => { onAuthFailure = fn; };

const readCookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.split('=')[1];

async function parse(res) {
  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) return null;
  return res.json();
}

async function rawRequest(path, { method = 'GET', body, headers = {}, auth = true, isForm = false } = {}) {
  const h = { ...headers };
  if (body && !isForm) h['Content-Type'] = 'application/json';
  if (auth && accessToken) h.Authorization = `Bearer ${accessToken}`;
  const res = await fetch(`${BASE}${path}`, {
    method, headers: h, credentials: 'include',
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  return res;
}

/** Restore a session from the refresh cookie. Single-flight so parallel 401s share one refresh. */
export function refreshSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const res = await rawRequest('/auth/refresh', { method: 'POST', auth: false, headers: { 'X-CSRF-Token': readCookie('tf_csrf') || '' } });
      const json = await parse(res);
      if (!res.ok) throw new ApiError(json?.message || 'Session expired', res.status, json?.code);
      accessToken = json.data.accessToken;
      return json.data;
    })().finally(() => { refreshPromise = null; });
  }
  return refreshPromise;
}

async function request(path, opts = {}, retry = true) {
  let res;
  try {
    res = await rawRequest(path, opts);
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'NETWORK_ERROR');
  }
  if (res.status === 401 && retry && opts.auth !== false && !path.startsWith('/auth/')) {
    try {
      await refreshSession();
      return request(path, opts, false);
    } catch {
      accessToken = null;
      onAuthFailure();
    }
  }
  if (opts.raw && res.ok) return res;
  const json = await parse(res);
  if (!res.ok) throw new ApiError(json?.message || `Request failed (${res.status})`, res.status, json?.code, json?.errors || []);
  return json?.data ?? null;
}

const qs = (params) => {
  const p = Object.entries(params || {}).filter(([, v]) => v !== undefined && v !== null && v !== '');
  return p.length ? `?${new URLSearchParams(p).toString()}` : '';
};

export const api = {
  get: (path, params, opts) => request(`${path}${qs(params)}`, opts),
  post: (path, body, opts) => request(path, { method: 'POST', body: body ?? {}, ...opts }),
  patch: (path, body) => request(path, { method: 'PATCH', body: body ?? {} }),
  delete: (path) => request(path, { method: 'DELETE' }),
  upload: (path, file) => {
    const form = new FormData();
    form.append('file', file);
    return request(path, { method: 'POST', body: form, isForm: true });
  },
  /** Download a private file (needs the auth header, so we fetch it as a blob). */
  async download(path, filename) {
    const res = await request(path, { raw: true });
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  },
};

export const fileUrl = (kind, name) => (name ? `${BASE}/files/${kind}/${name}` : null);
