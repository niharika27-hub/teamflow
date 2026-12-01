import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FolderKanban, Pencil, Plus, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input, Select, Textarea } from '../../components/ui/Input.jsx';
import { SearchBar } from '../../components/ui/SearchBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { EmptyState, ErrorState } from '../../components/ui/States.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { Badge, statusTone } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { workApi } from '../../services/endpoints.js';
import { fieldErrors } from '../../utils/validators.js';
import { formatDate } from '../../utils/format.js';

function WorkspaceForm({ open, onClose, initial, onSaved }) {
  const { currentId } = useOrganisation();
  const { toast, notifyError } = useNotifications();
  const editing = !!initial;
  const [values, setValues] = useState({ name: initial?.name || '', description: initial?.description || '', status: initial?.status || 'active' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (values.name.trim().length < 2) return setErrors({ name: 'Name must be at least 2 characters' });
    setBusy(true);
    try {
      if (editing) await workApi.updateWorkspace(initial._id, values);
      else await workApi.createWorkspace(currentId, { name: values.name.trim(), description: values.description });
      toast.success(editing ? 'Workspace updated' : 'Workspace created');
      onSaved();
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
    <Modal open={open} onClose={onClose} title={editing ? 'Edit workspace' : 'New workspace'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="ws-form" loading={busy}>{editing ? 'Save changes' : 'Create workspace'}</Button></>}>
      <form id="ws-form" onSubmit={submit} noValidate className="space-y-4">
        <Input label="Name" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} error={errors.name} />
        <Textarea label="Description" value={values.description} onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} />
        {editing && <Select label="Status" value={values.status} onChange={(e) => setValues((v) => ({ ...v, status: e.target.value }))} options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} />}
      </form>
    </Modal>
  );
}

export default function Workspaces() {
  const { currentId } = useOrganisation();
  const { canManageWorkspaces } = usePermissions();
  const { toast, notifyError } = useNotifications();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const debounced = useDebounce(search);
  const { page, limit, setPage, reset } = usePagination(9);
  const [form, setForm] = useState(null); // null | 'new' | workspace
  const [toDelete, setToDelete] = useState(null);

  const { data, loading, error, reload } = useFetch(
    () => workApi.workspaces(currentId, { search: debounced, status, page, limit, sort: 'createdAt', order: 'desc' }),
    [currentId, debounced, status, page, limit]
  );

  const filtersActive = !!(debounced || status);

  return (
    <>
      <PageHeader
        title="Workspaces"
        description="Group related tasks into workspaces."
        actions={canManageWorkspaces && <Button icon={Plus} onClick={() => setForm('new')}>New workspace</Button>}
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBar value={search} onChange={(v) => { setSearch(v); reset(); }} placeholder="Search workspaces…" className="w-full sm:w-72" label="Search workspaces" />
        <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} placeholder="All statuses" options={[{ value: 'active', label: 'Active' }, { value: 'archived', label: 'Archived' }]} className="w-40" />
      </div>

      {loading && !data ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : error && !data ? (
        <Card><ErrorState error={error} onRetry={reload} /></Card>
      ) : data.items.length === 0 ? (
        <Card><EmptyState icon={FolderKanban}
          title={filtersActive ? 'No workspaces match your filters' : 'No workspaces yet'}
          description={filtersActive ? 'Try a different search or clear the filters.' : canManageWorkspaces ? 'Create your first workspace to start adding tasks.' : 'An admin has not created any workspaces yet.'}
          action={!filtersActive && canManageWorkspaces ? <Button icon={Plus} onClick={() => setForm('new')}>New workspace</Button> : null} /></Card>
      ) : (
        <>
          <div className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${loading ? 'opacity-60' : ''}`}>
            {data.items.map((w) => {
              const pct = w.taskCount ? Math.round((w.completedCount / w.taskCount) * 100) : 0;
              return (
                <Card key={w._id} className="group flex flex-col p-5 transition-shadow hover:shadow-pop">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/app/${currentId}/workspaces/${w._id}`} className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold group-hover:text-accent">{w.name}</h3>
                    </Link>
                    <Badge tone={statusTone[w.status]}>{w.status}</Badge>
                  </div>
                  <p className="mt-1.5 line-clamp-2 min-h-[2.5rem] text-[13px] text-muted">{w.description || 'No description'}</p>
                  <div className="mt-4">
                    <div className="mb-1.5 flex justify-between text-xs text-muted"><span>{w.completedCount}/{w.taskCount} tasks done</span><span>{pct}%</span></div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-ok" style={{ width: `${pct}%` }} /></div>
                  </div>
                  <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs text-muted">Created {formatDate(w.createdAt)}</span>
                    {canManageWorkspaces && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" icon={Pencil} aria-label={`Edit ${w.name}`} onClick={() => setForm(w)} />
                        <Button variant="danger-ghost" size="sm" icon={Trash2} aria-label={`Delete ${w.name}`} onClick={() => setToDelete(w)} />
                      </div>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
          <Card className="mt-4"><Pagination pagination={data.pagination} onPage={setPage} disabled={loading} /></Card>
        </>
      )}

      {form && <WorkspaceForm key={form === 'new' ? 'new' : form._id} open onClose={() => setForm(null)} initial={form === 'new' ? null : form} onSaved={reload} />}
      <ConfirmDialog
        open={!!toDelete}
        title="Delete workspace?"
        message={toDelete ? `“${toDelete.name}” and all of its ${toDelete.taskCount} task(s) and attachments will be permanently deleted.` : ''}
        confirmLabel="Delete workspace"
        onClose={() => setToDelete(null)}
        onConfirm={async () => {
          try { await workApi.deleteWorkspace(toDelete._id); toast.success('Workspace deleted'); reload(); } catch (err) { notifyError(err); throw err; }
        }}
      />
    </>
  );
}
