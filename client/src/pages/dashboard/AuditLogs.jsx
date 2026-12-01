import { useState } from 'react';
import { FileClock } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { orgApi } from '../../services/endpoints.js';
import { ACTION_LABELS, actionLabel, formatDateTime } from '../../utils/format.js';

export const actionOptions = Object.keys(ACTION_LABELS).map((a) => ({ value: a, label: actionLabel(a) }));

/** Shared by the organisation and super-admin audit pages. */
export function AuditTable({ load, deps, members, showOrg }) {
  const [action, setAction] = useState('');
  const [actorId, setActorId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const { page, limit, setPage, reset } = usePagination(15);
  const { data, loading, error, reload } = useFetch(
    () => load({ action, actorId, from: from ? new Date(from).toISOString() : '', to: to ? new Date(`${to}T23:59:59`).toISOString() : '', page, limit }),
    [...deps, action, actorId, from, to, page, limit]
  );
  const active = !!(action || actorId || from || to);

  const columns = [
    { key: 'createdAt', header: 'When', render: (l) => <span className="whitespace-nowrap text-muted">{formatDateTime(l.createdAt)}</span> },
    { key: 'actor', header: 'User', render: (l) => (l.actorId ? <span className="inline-flex items-center gap-2"><Avatar name={l.actorId.fullName} size="xs" />{l.actorId.fullName}</span> : <span className="text-muted">System</span>) },
    { key: 'action', header: 'Action', render: (l) => <span><span className="font-medium">{actionLabel(l.action)}</span> <code className="ml-1 hidden text-xs text-muted lg:inline">{l.action}</code></span> },
    ...(showOrg ? [{ key: 'org', header: 'Organisation', render: (l) => l.organisationId?.name || <span className="text-muted">—</span> }] : []),
    { key: 'target', header: 'Target', render: (l) => <span className="text-muted">{l.resourceType || '—'}</span> },
    { key: 'meta', header: 'Details', render: (l) => <span className="block max-w-56 truncate text-xs text-muted" title={JSON.stringify(l.metadata)}>{l.metadata && Object.keys(l.metadata).length ? Object.entries(l.metadata).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join(', ') : '—'}</span> },
  ];

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <Select aria-label="Filter by action" value={action} onChange={(e) => { setAction(e.target.value); reset(); }} placeholder="All actions" options={actionOptions} className="w-56" />
        {members && <Select aria-label="Filter by user" value={actorId} onChange={(e) => { setActorId(e.target.value); reset(); }} placeholder="Any user" options={members.map((m) => ({ value: m.userId, label: m.fullName }))} className="w-48" />}
        <Input aria-label="From date" type="date" value={from} onChange={(e) => { setFrom(e.target.value); reset(); }} className="w-40" />
        <Input aria-label="To date" type="date" value={to} onChange={(e) => { setTo(e.target.value); reset(); }} className="w-40" />
        {active && <Button variant="ghost" onClick={() => { setAction(''); setActorId(''); setFrom(''); setTo(''); reset(); }}>Clear</Button>}
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Audit log"
          empty={{ icon: FileClock, title: active ? 'No events match your filters' : 'No audit events yet' }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>
    </>
  );
}

export default function AuditLogs() {
  const { currentId } = useOrganisation();
  const members = useFetch(() => orgApi.members(currentId, { limit: 100 }), [currentId]);
  return (
    <>
      <PageHeader title="Audit logs" description="A record of important actions in this organisation." />
      <AuditTable load={(p) => orgApi.auditLogs(currentId, p)} deps={[currentId]} members={members.data?.items} />
    </>
  );
}
