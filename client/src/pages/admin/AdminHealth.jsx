import { RotateCw } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader, StatCard } from '../../components/ui/Card.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { adminApi } from '../../services/endpoints.js';
import { formatDateTime, formatNumber } from '../../utils/format.js';

const uptime = (s) => `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;

export default function AdminHealth() {
  const { data, loading, error, reload } = useFetch(() => adminApi.health());
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  const d = data;
  return (
    <>
      <PageHeader title="System health" description="Live metrics from the API process you are connected to." actions={<Button variant="secondary" icon={RotateCw} onClick={reload} loading={loading}>Refresh</Button>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {loading && !d ? [0, 1, 2, 3].map((i) => <CardSkeleton key={i} />) : (
          <>
            <StatCard label="Status" value={<Badge tone={d.status === 'ok' ? 'success' : 'danger'} dot>{d.status}</Badge>} hint={`Database ${d.database}`} />
            <StatCard label="Uptime" value={uptime(d.uptimeSeconds)} />
            <StatCard label="Memory (RSS)" value={`${d.memoryMb} MB`} />
            <StatCard label="Avg response time" value={`${d.avgResponseMs} ms`} hint={`${formatNumber(d.requestCount)} requests · ${formatNumber(d.errorCount)} errors`} />
          </>
        )}
      </div>
      <Card className="mt-6">
        <CardHeader title="Recent errors" />
        {!d || d.recentErrors.length === 0 ? <p className="p-5 text-sm text-muted">No server errors recorded since start-up.</p> : (
          <ul className="divide-y divide-line">{d.recentErrors.map((e, i) => <li key={i} className="px-5 py-3 text-sm"><p className="font-medium text-bad">{e.message}</p><p className="text-xs text-muted">{e.path} · {formatDateTime(e.at)}</p></li>)}</ul>
        )}
      </Card>
    </>
  );
}
