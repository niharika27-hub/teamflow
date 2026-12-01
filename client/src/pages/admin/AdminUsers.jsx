import { useState } from 'react';
import { Ban, CheckCircle2, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Select } from '../../components/ui/Input.jsx';
import { SearchBar } from '../../components/ui/SearchBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { adminApi } from '../../services/endpoints.js';
import { formatDate, formatDateTime } from '../../utils/format.js';

export default function AdminUsers() {
  const { user: me } = useAuth();
  const { toast, notifyError } = useNotifications();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const debounced = useDebounce(search);
  const { page, limit, setPage, reset } = usePagination(10);
  const [target, setTarget] = useState(null);
  const { data, loading, error, reload } = useFetch(() => adminApi.users({ search: debounced, status, page, limit }), [debounced, status, page, limit]);

  const columns = [
    { key: 'name', header: 'User', render: (u) => <div className="flex items-center gap-3"><Avatar name={u.fullName} src={u.avatar} size="sm" /><div className="min-w-0"><p className="truncate font-medium">{u.fullName}</p><p className="truncate text-xs text-muted">{u.email}</p></div></div> },
    { key: 'role', header: 'Role', render: (u) => <Badge tone={u.globalRole === 'superadmin' ? 'danger' : 'neutral'}>{u.globalRole}</Badge> },
    { key: 'status', header: 'Status', render: (u) => <Badge tone={u.isActive ? 'success' : 'danger'} dot>{u.isActive ? 'Active' : 'Suspended'}</Badge> },
    { key: 'verified', header: 'Email', render: (u) => <span className="text-muted">{u.isEmailVerified ? 'Verified' : 'Unverified'}</span> },
    { key: 'lastLogin', header: 'Last login', render: (u) => <span className="text-muted">{formatDateTime(u.lastLogin)}</span> },
    { key: 'createdAt', header: 'Joined', render: (u) => <span className="text-muted">{formatDate(u.createdAt)}</span> },
    { key: 'actions', header: '', align: 'right', render: (u) => u._id !== me._id && u.globalRole !== 'superadmin' && (
      <Button variant={u.isActive ? 'danger-ghost' : 'secondary'} size="sm" icon={u.isActive ? Ban : CheckCircle2} onClick={() => setTarget(u)}>{u.isActive ? 'Suspend' : 'Reactivate'}</Button>
    ) },
  ];

  return (
    <>
      <PageHeader title="Users" description="All registered accounts." />
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBar value={search} onChange={(v) => { setSearch(v); reset(); }} placeholder="Search name or email…" className="w-full sm:w-72" label="Search users" />
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} placeholder="All statuses" options={[{ value: 'active', label: 'Active' }, { value: 'suspended', label: 'Suspended' }]} className="w-40" />
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Users" empty={{ icon: Users, title: 'No users found' }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>
      <ConfirmDialog open={!!target} danger={target?.isActive} title={target?.isActive ? `Suspend ${target?.fullName}?` : `Reactivate ${target?.fullName}?`}
        message={target?.isActive ? 'They will be signed out everywhere and cannot log in until reactivated.' : 'They will be able to log in again.'}
        confirmLabel={target?.isActive ? 'Suspend user' : 'Reactivate'} onClose={() => setTarget(null)}
        onConfirm={async () => { try { await adminApi.setUserStatus(target._id, !target.isActive); toast.success(target.isActive ? 'User suspended' : 'User reactivated'); reload(); } catch (err) { notifyError(err); throw err; } }} />
    </>
  );
}
