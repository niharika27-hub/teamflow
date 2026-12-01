import { useState } from 'react';
import { CreditCard } from 'lucide-react';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Select } from '../../components/ui/Input.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Badge, statusTone } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { usePagination } from '../../hooks/usePagination.js';
import { adminApi } from '../../services/endpoints.js';
import { formatDate } from '../../utils/format.js';

export default function AdminSubscriptions() {
  const [plan, setPlan] = useState('');
  const [status, setStatus] = useState('');
  const { page, limit, setPage, reset } = usePagination(10);
  const { data, loading, error, reload } = useFetch(() => adminApi.subscriptions({ plan, status, page, limit, sort: 'updatedAt' }), [plan, status, page, limit]);

  const columns = [
    { key: 'org', header: 'Organisation', render: (s) => <span className="font-medium">{s.organisationId?.name || 'Deleted'}</span> },
    { key: 'plan', header: 'Plan', render: (s) => <Badge tone={s.plan === 'free' ? 'neutral' : 'accent'}>{s.plan}</Badge> },
    { key: 'status', header: 'Status', render: (s) => <Badge tone={statusTone[s.status]} dot>{s.status.replace('_', ' ')}</Badge> },
    { key: 'source', header: 'Source', render: (s) => <span className="text-muted">{s.simulated ? 'Simulator' : s.stripeSubscriptionId ? 'Stripe' : '—'}</span> },
    { key: 'period', header: 'Current period ends', render: (s) => <span className="text-muted">{formatDate(s.currentPeriodEnd)}</span> },
    { key: 'cancel', header: 'Cancels', render: (s) => (s.cancelAtPeriodEnd ? <Badge tone="warning">at period end</Badge> : <span className="text-muted">—</span>) },
  ];

  return (
    <>
      <PageHeader title="Subscriptions" description="Subscription records across organisations." />
      <div className="mb-4 flex flex-wrap gap-3">
        <Select aria-label="Filter by plan" value={plan} onChange={(e) => { setPlan(e.target.value); reset(); }} placeholder="All plans" options={['free', 'pro', 'business'].map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} className="w-40" />
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} placeholder="All statuses" options={['none', 'trialing', 'active', 'past_due', 'canceled'].map((s) => ({ value: s, label: s.replace('_', ' ') }))} className="w-44" />
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Subscriptions" empty={{ icon: CreditCard, title: 'No subscriptions found' }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>
    </>
  );
}
