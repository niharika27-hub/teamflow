import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LogOut, Trash2, UserPlus, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input, Select } from '../../components/ui/Input.jsx';
import { SearchBar } from '../../components/ui/SearchBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge, roleTone } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { orgApi } from '../../services/endpoints.js';
import { EMAIL_RE, fieldErrors } from '../../utils/validators.js';
import { formatDate } from '../../utils/format.js';

export function InviteModal({ open, onClose, onSent }) {
  const { currentId } = useOrganisation();
  const { isOwner } = usePermissions();
  const { toast, notifyError } = useNotifications();
  const [values, setValues] = useState({ email: '', role: 'member' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!EMAIL_RE.test(values.email.trim())) return setErrors({ email: 'Enter a valid email address' });
    setErrors({});
    setBusy(true);
    try {
      await orgApi.invite(currentId, { email: values.email.trim(), role: values.role });
      toast.success(`Invitation sent to ${values.email.trim()}`);
      setValues({ email: '', role: 'member' });
      onSent?.();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      notifyError(err);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <Modal open={open} onClose={onClose} title="Invite a team member" description="They will receive an email with a link that expires in 7 days."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="invite-form" loading={busy}>Send invitation</Button></>}>
      <form id="invite-form" onSubmit={submit} noValidate className="space-y-4">
        <Input label="Email address" type="email" value={values.email} onChange={(e) => setValues((v) => ({ ...v, email: e.target.value }))} error={errors.email} autoComplete="off" />
        <Select label="Role" value={values.role} onChange={(e) => setValues((v) => ({ ...v, role: e.target.value }))}
          options={[{ value: 'member', label: 'Member' }, ...(isOwner ? [{ value: 'admin', label: 'Admin' }] : [])]}
          hint={isOwner ? 'Admins can invite and manage members and workspaces.' : 'Only the owner can invite admins.'} />
      </form>
    </Modal>
  );
}

export default function Team() {
  const { currentId, current, reload } = useOrganisation();
  const perms = usePermissions();
  const { user } = useAuth();
  const { toast, notifyError } = useNotifications();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('');
  const debounced = useDebounce(search);
  const { page, limit, setPage, reset } = usePagination(10);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [toRemove, setToRemove] = useState(null);

  const { data, loading, error, reload: refetch } = useFetch(
    () => orgApi.members(currentId, { search: debounced, role, page, limit }),
    [currentId, debounced, role, page, limit]
  );

  async function changeRole(member, newRole) {
    try { await orgApi.setRole(currentId, member.userId, newRole); toast.success(`${member.fullName} is now ${newRole}`); refetch(); } catch (err) { notifyError(err); refetch(); }
  }

  const canRemove = (m) => m.role !== 'owner' && (m.userId === user._id || perms.isOwner || (perms.isAdmin && m.role === 'member'));
  const columns = [
    { key: 'name', header: 'Member', render: (m) => (
      <div className="flex items-center gap-3">
        <Avatar name={m.fullName} src={m.avatar} size="sm" />
        <div className="min-w-0"><p className="truncate font-medium">{m.fullName}{m.userId === user._id && <span className="ml-1.5 text-xs text-muted">(you)</span>}</p><p className="truncate text-xs text-muted">{m.email}</p></div>
      </div>
    ) },
    { key: 'role', header: 'Role', render: (m) => (perms.canChangeRoles && m.role !== 'owner'
      ? <Select aria-label={`Role for ${m.fullName}`} value={m.role} onChange={(e) => changeRole(m, e.target.value)} options={[{ value: 'member', label: 'Member' }, { value: 'admin', label: 'Admin' }]} className="w-28" />
      : <Badge tone={roleTone[m.role]}>{m.role}</Badge>) },
    { key: 'joinedAt', header: 'Joined', render: (m) => <span className="text-muted">{formatDate(m.joinedAt)}</span> },
    { key: 'actions', header: '', align: 'right', render: (m) => canRemove(m) && (
      m.userId === user._id
        ? <Button variant="danger-ghost" size="sm" icon={LogOut} onClick={() => setToRemove(m)}>Leave</Button>
        : <Button variant="danger-ghost" size="sm" icon={Trash2} aria-label={`Remove ${m.fullName}`} onClick={() => setToRemove(m)} />
    ) },
  ];

  const filtersActive = !!(debounced || role);
  return (
    <>
      <PageHeader title="Team" description={`People with access to ${current?.name}.`}
        actions={perms.canManageTeam && <Button icon={UserPlus} onClick={() => setInviteOpen(true)}>Invite member</Button>} />
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBar value={search} onChange={(v) => { setSearch(v); reset(); }} placeholder="Search by name or email…" className="w-full sm:w-72" label="Search members" />
        <Select aria-label="Filter by role" value={role} onChange={(e) => { setRole(e.target.value); reset(); }} placeholder="All roles" options={[{ value: 'owner', label: 'Owner' }, { value: 'admin', label: 'Admin' }, { value: 'member', label: 'Member' }]} className="w-36" />
      </div>
      <Card>
        <DataTable columns={columns} rows={data?.items} rowKey={(m) => m.userId} loading={loading} error={error} onRetry={refetch} caption="Team members"
          empty={{ icon: Users, title: filtersActive ? 'No members match your filters' : 'No members', description: filtersActive ? 'Try a different search.' : undefined }} />
        <Pagination pagination={data?.pagination} onPage={setPage} disabled={loading} />
      </Card>

      <InviteModal open={inviteOpen} onClose={() => setInviteOpen(false)} onSent={refetch} />
      <ConfirmDialog
        open={!!toRemove}
        title={toRemove?.userId === user._id ? 'Leave organisation?' : 'Remove member?'}
        message={toRemove?.userId === user._id ? `You will lose access to ${current?.name}.` : `${toRemove?.fullName} will lose access to ${current?.name}. Their assigned tasks become unassigned.`}
        confirmLabel={toRemove?.userId === user._id ? 'Leave' : 'Remove'}
        onClose={() => setToRemove(null)}
        onConfirm={async () => {
          try {
            await orgApi.removeMember(currentId, toRemove.userId);
            toast.success(toRemove.userId === user._id ? 'You left the organisation' : 'Member removed');
            if (toRemove.userId === user._id) { await reload(); navigate('/app', { replace: true }); } else refetch();
          } catch (err) { notifyError(err); throw err; }
        }}
      />
    </>
  );
}
