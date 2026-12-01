// Very small in-memory metrics collector (per process).
export const metrics = {
  startedAt: Date.now(),
  requests: 0,
  errors: 0,
  totalMs: 0,
  recentErrors: [],
};

export function recordRequest(ms) {
  metrics.requests += 1;
  metrics.totalMs += ms;
}

export function recordError(entry) {
  metrics.recentErrors.unshift({ ...entry, at: new Date() });
  if (metrics.recentErrors.length > 20) metrics.recentErrors.pop();
}

export const snapshot = () => ({
  requestCount: metrics.requests,
  errorCount: metrics.errors,
  avgResponseMs: metrics.requests ? Math.round((metrics.totalMs / metrics.requests) * 100) / 100 : 0,
  uptimeSeconds: Math.round(process.uptime()),
  memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
});
