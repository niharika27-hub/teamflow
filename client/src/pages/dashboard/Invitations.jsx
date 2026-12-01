import { useState } from 'react';
import { Mail, RotateCw, UserPlus, XCircle } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Select } from '../../components/ui/Input.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Badge, roleTone, statusTone } from '../../components/ui/Badge.jsx';
import { InviteModal } from './Team.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { orgApi } from '../../services/endpoints.js';
import { formatDate } from '../../utils/format.js';

export default function Invitations() {
  const { currentId } = useOrganisation();
  const { toast, notifyError } = useNotifications();
  const [status, setStatus] = useState('pending');
  const { page, limit, setPage, reset } = usePagination(10);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toRevoke, setToRevoke] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const { data, loading, error, reload } = useFetch(() => orgApi.invitations(currentId, { status, page, limit }), [currentId, status, page, limit]);

  async function resend(inv) {
    setBusyId(inv._id);
    try { await orgApi.resendInvite(currentId, inv._id); toast.success(`Invitation resent to ${inv.email}`); reload(); } catch (err) { notifyError(err); } finally { setBusyId(null); }
  }

  const columns = [
    { key: 'email', header: 'Email', render: (i) => <span className="font-medium">{i.email}</span> },
    { key: 'role', header: 'Role', render: (i) => <Badge tone={roleTone[i.role]}>{i.role}</Badge> },
    { key: 'status', header: 'Status', render: (i) => <Badge tone={statusTone[i.effectiveStatus || i.status]} dot>{i.effectiveStatus || i.status}</Badge> },
    { key: 'invitedBy', header: 'Invited by', render: (i) => <span className="text-muted">{i.invitedBy?.fullName || '—'}</span> },
    { key: 'expiresAt', header: 'Expires', render: (i) => <span className="text-muted">{formatDate(i.expiresAt)}</span> },
    { key: 'actions', header: '', align: 'right', render: (i) => ['pending', 'expired'].includes(i.effectiveStatus || i.status) && (
      <div className="flex justify-end gap-1">
        <Button variant="secondary" size="sm" icon={RotateCw} loading={busyId === i._id} onClick={() => resend(i)}>Resend</Button>
        {i.status === 'pending' && <Button variant="danger-ghost" size="sm" icon={XCircle} onClick={() => setToRevoke(i)}>Cancel</Button>}
      </div>
    ) },
  ];

  return (
    <>
      <PageHeader title="Invitations" description="Track and manage invitations you have sent." actions={<Button icon={UserPlus} onClick={() => setInviteOpen(true)}>Invite member</Button>} />
      <div className="mb-4">
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} placeholder="All statuses"
          options={['pending', 'accepted', 'expired', 'revoked', 'rejected'].map((s) => ({ value: s, label: s[0].toUpperCase() + s.slice(1) }))} className="w-44" />
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} loading={loading} error={error} onRetry={reload} caption="Invitations"
          empty={{ icon: Mail, title: status ? `No ${status} invitations` : 'No invitations yet', description: 'Invite teammates by email to give them access.', action: <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>Invite member</Button> }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>
      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} onSent={reload} />
      <ConfirmDialog open={!!toRevoke} title="Cancel invitation?" message={`The link sent to ${toRevoke?.email} will stop working.`} confirmLabel="Cancel invitation" onClose={() => setToRevoke(null)}
        onConfirm={async () => { try { await orgApi.revokeInvite(currentId, toRevoke._id); toast.success('Invitation cancelled'); reload(); } catch (err) { notifyError(err); throw err; } }} />
    </>
  );
}
