import { Building2, CreditCard, IndianRupee, Layers, Users, Wallet } from 'lucide-react';
import { Card, CardHeader, PageHeader, StatCard } from '../../components/ui/Card.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { adminApi } from '../../services/endpoints.js';
import { formatDateTime, formatNumber, formatRupees } from '../../utils/format.js';

export default function AdminOverview() {
  const { data, loading, error, reload } = useFetch(() => adminApi.dashboard());
  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  const d = data;
  return (
    <>
      <PageHeader title="Platform overview" description="Everything across all organisations." />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {loading && !d ? [0, 1, 2, 3, 4, 5].map((i) => <CardSkeleton key={i} />) : (
          <>
            <StatCard label="Registered users" value={formatNumber(d.totalUsers)} icon={Users} />
            <StatCard label="Organisations" value={formatNumber(d.totalOrganisations)} icon={Building2} hint={`${d.freeOrganisations} free · ${d.paidOrganisations} paid`} />
            <StatCard label="Active subscriptions" value={formatNumber(d.activeSubscriptions)} icon={CreditCard} />
            <StatCard label="Free organisations" value={formatNumber(d.freeOrganisations)} icon={Layers} />
            <StatCard label="Paid organisations" value={formatNumber(d.paidOrganisations)} icon={Wallet} />
            <StatCard label="Estimated MRR" value={formatRupees(d.estimatedMrr)} icon={IndianRupee} hint="Active paid subscriptions × plan price" />
          </>
        )}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="System health" />
          <dl className="grid grid-cols-2 gap-4 p-5 text-sm">
            {loading && !d ? null : (
              <>
                <div><dt className="text-muted">Status</dt><dd className="mt-1"><Badge tone={d.health.status === 'ok' ? 'success' : 'danger'} dot>{d.health.status}</Badge></dd></div>
                <div><dt className="text-muted">Database</dt><dd className="mt-1 font-medium">{d.health.database}</dd></div>
                <div><dt className="text-muted">Requests served</dt><dd className="mt-1 font-medium">{formatNumber(d.health.requestCount)}</dd></div>
                <div><dt className="text-muted">Avg response</dt><dd className="mt-1 font-medium">{d.health.avgResponseMs} ms</dd></div>
              </>
            )}
          </dl>
        </Card>
        <Card>
          <CardHeader title="Recent errors" description="Server errors since the process started" />
          {loading && !d ? null : d.recentErrors.length === 0 ? <p className="p-5 text-sm text-muted">No errors recorded.</p> : (
            <ul className="divide-y divide-line">
              {d.recentErrors.slice(0, 6).map((e, i) => (
                <li key={i} className="px-5 py-3 text-sm"><p className="truncate font-medium text-bad">{e.message}</p><p className="text-xs text-muted">{e.path} · {formatDateTime(e.at)}</p></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
