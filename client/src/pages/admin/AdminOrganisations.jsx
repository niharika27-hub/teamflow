import { useState } from 'react';
import { Building2 } from 'lucide-react';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Select } from '../../components/ui/Input.jsx';
import { SearchBar } from '../../components/ui/SearchBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge, statusTone } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePagination } from '../../hooks/usePagination.js';
import { adminApi } from '../../services/endpoints.js';
import { formatDate } from '../../utils/format.js';

export default function AdminOrganisations() {
  const [search, setSearch] = useState('');
  const [plan, setPlan] = useState('');
  const debounced = useDebounce(search);
  const { page, limit, setPage, reset } = usePagination(10);
  const { data, loading, error, reload } = useFetch(() => adminApi.organisations({ search: debounced, plan, page, limit }), [debounced, plan, page, limit]);

  const columns = [
    { key: 'name', header: 'Organisation', render: (o) => <div className="flex items-center gap-3"><Avatar name={o.name} src={o.logo} kind="logos" size="sm" square /><div className="min-w-0"><p className="truncate font-medium">{o.name}</p><p className="truncate text-xs text-muted">/{o.slug}</p></div></div> },
    { key: 'owner', header: 'Owner', render: (o) => <div className="min-w-0"><p className="truncate">{o.ownerId?.fullName}</p><p className="truncate text-xs text-muted">{o.ownerId?.email}</p></div> },
    { key: 'plan', header: 'Plan', render: (o) => <Badge tone={o.plan === 'free' ? 'neutral' : 'accent'}>{o.plan}</Badge> },
    { key: 'status', header: 'Subscription', render: (o) => <Badge tone={statusTone[o.subscriptionStatus]} dot>{o.subscriptionStatus.replace('_', ' ')}</Badge> },
    { key: 'members', header: 'Members', render: (o) => o.memberCount },
    { key: 'createdAt', header: 'Created', render: (o) => <span className="text-muted">{formatDate(o.createdAt)}</span> },
  ];

  return (
    <>
      <PageHeader title="Organisations" description="Every organisation on the platform." />
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBar value={search} onChange={(v) => { setSearch(v); reset(); }} placeholder="Search organisations…" className="w-full sm:w-72" label="Search organisations" />
        <Select aria-label="Filter by plan" value={plan} onChange={(e) => { setPlan(e.target.value); reset(); }} placeholder="All plans" options={['free', 'pro', 'business'].map((p) => ({ value: p, label: p[0].toUpperCase() + p.slice(1) }))} className="w-40" />
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Organisations" empty={{ icon: Building2, title: 'No organisations found' }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>
    </>
  );
}
