import { useCallback, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Calendar, Download, Kanban, List, Paperclip, Plus, Trash2, Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Input, Select, Textarea } from '../../components/ui/Input.jsx';
import { SearchBar } from '../../components/ui/SearchBar.jsx';
import { Pagination } from '../../components/ui/Pagination.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { EmptyState, ErrorState } from '../../components/ui/States.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { Badge, priorityTone, statusTone } from '../../components/ui/Badge.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { usePagination } from '../../hooks/usePagination.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { orgApi, workApi } from '../../services/endpoints.js';
import { fieldErrors } from '../../utils/validators.js';
import { formatDate, PRIORITIES, PRIORITY_LABELS, STATUSES, STATUS_LABELS } from '../../utils/format.js';

const idOf = (v) => (v && typeof v === 'object' ? v._id : v);
const toInputDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');

/* ------------------------------ Task modal ------------------------------ */

function TaskModal({ task, workspaceId, members, canModify, canAttach, onClose, onChanged }) {
  const editing = !!task;
  const { toast, notifyError } = useNotifications();
  const [values, setValues] = useState({
    title: task?.title || '', description: task?.description || '', status: task?.status || 'todo',
    priority: task?.priority || 'medium', dueDate: toInputDate(task?.dueDate), assignedTo: idOf(task?.assignedTo) || '',
  });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [attachments, setAttachments] = useState(task?.attachments || []);
  const [uploading, setUploading] = useState(false);
  const readOnly = editing && !canModify;
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function save(e) {
    e.preventDefault();
    if (!values.title.trim()) return setErrors({ title: 'Title is required' });
    setErrors({});
    setBusy(true);
    const payload = { ...values, title: values.title.trim(), dueDate: values.dueDate || (editing ? null : undefined), assignedTo: values.assignedTo || (editing ? null : undefined) };
    try {
      if (editing) await workApi.updateTask(task._id, payload);
      else await workApi.createTask(workspaceId, payload);
      toast.success(editing ? 'Task updated' : 'Task created');
      onChanged();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      notifyError(err);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  async function upload(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const data = await workApi.attach(task._id, file);
      setAttachments(data.task.attachments);
      toast.success('File uploaded');
      onChanged();
    } catch (err) { notifyError(err); } finally { setUploading(false); }
  }

  async function removeAttachment(att) {
    try {
      await workApi.deleteAttachment(task._id, att._id);
      setAttachments((a) => a.filter((x) => x._id !== att._id));
      onChanged();
    } catch (err) { notifyError(err); }
  }

  return (
    <>
      <Modal
        open
        onClose={onClose}
        size="lg"
        title={editing ? (readOnly ? 'Task details' : 'Edit task') : 'New task'}
        footer={(
          <>
            {editing && canModify && <Button variant="danger-ghost" icon={Trash2} className="mr-auto" onClick={() => setConfirmDelete(true)}>Delete</Button>}
            <Button variant="secondary" onClick={onClose}>{readOnly ? 'Close' : 'Cancel'}</Button>
            {!readOnly && <Button type="submit" form="task-form" loading={busy}>{editing ? 'Save changes' : 'Create task'}</Button>}
          </>
        )}
      >
        <form id="task-form" onSubmit={save} noValidate className="space-y-4">
          <fieldset disabled={readOnly} className="space-y-4">
            <Input label="Title" value={values.title} onChange={set('title')} error={errors.title} required />
            <Textarea label="Description" value={values.description} onChange={set('description')} error={errors.description} rows={4} />
            <div className="grid gap-4 sm:grid-cols-2">
              <Select label="Status" value={values.status} onChange={set('status')} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} />
              <Select label="Priority" value={values.priority} onChange={set('priority')} options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} error={errors.priority} />
              <Input label="Due date" type="date" value={values.dueDate} onChange={set('dueDate')} error={errors.dueDate} />
              <Select label="Assignee" value={values.assignedTo} onChange={set('assignedTo')} placeholder="Unassigned" options={members.map((m) => ({ value: m.userId, label: m.fullName }))} error={errors.assignedTo} />
            </div>
          </fieldset>
        </form>

        {editing && (
          <div className="mt-6 border-t border-line pt-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><Paperclip className="size-4" aria-hidden />Attachments</h3>
              {canModify && canAttach && (
                <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium hover:bg-surface-2 has-[:disabled]:opacity-50">
                  <Upload className="size-4" aria-hidden />{uploading ? 'Uploading…' : 'Upload file'}
                  <input type="file" className="sr-only" onChange={upload} disabled={uploading} accept=".png,.jpg,.jpeg,.webp,.pdf,.txt,.csv" aria-label="Upload attachment" />
                </label>
              )}
            </div>
            {!canAttach && canModify && <p className="text-xs text-muted">File attachments are not available on your plan.</p>}
            {attachments.length === 0 ? <p className="text-sm text-muted">No attachments.</p> : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {attachments.map((a) => (
                  <li key={a._id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{a.originalName}</span>
                    <span className="text-xs text-muted">{(a.size / 1024).toFixed(1)} KB</span>
                    <Button variant="ghost" size="sm" icon={Download} aria-label={`Download ${a.originalName}`} onClick={() => workApi.downloadAttachment(task._id, a).catch(notifyError)} />
                    {canModify && <Button variant="danger-ghost" size="sm" icon={Trash2} aria-label={`Remove ${a.originalName}`} onClick={() => removeAttachment(a)} />}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs text-muted">Allowed: images, PDF, text and CSV up to 5 MB.</p>
          </div>
        )}
      </Modal>
      <ConfirmDialog
        open={confirmDelete}
        title="Delete task?"
        message={`“${task?.title}” and its attachments will be permanently deleted.`}
        confirmLabel="Delete task"
        onClose={() => setConfirmDelete(false)}
        onConfirm={async () => {
          try { await workApi.deleteTask(task._id); toast.success('Task deleted'); onChanged(); onClose(); } catch (err) { notifyError(err); throw err; }
        }}
      />
    </>
  );
}

/* ----------------------------- Kanban board ----------------------------- */

function TaskCard({ task, onOpen, dragging, onDragStart, onDragEnd }) {
  const overdue = task.isOverdue;
  return (
    <div
      role="button"
      tabIndex={0}
      draggable
      aria-label={`Task: ${task.title}. Press Enter to open.`}
      onClick={() => onOpen(task)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(task); } }}
      onDragStart={(e) => { e.dataTransfer.setData('text/plain', task._id); e.dataTransfer.effectAllowed = 'move'; onDragStart(task); }}
      onDragEnd={onDragEnd}
      className={`cursor-grab rounded-lg border border-line bg-surface p-3 shadow-card transition hover:border-accent/50 active:cursor-grabbing ${dragging ? 'opacity-40' : ''}`}
    >
      <p className="text-sm font-medium leading-snug">{task.title}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <Badge tone={priorityTone[task.priority]}>{PRIORITY_LABELS[task.priority]}</Badge>
        {task.dueDate && (
          <span className={`inline-flex items-center gap-1 text-xs ${overdue ? 'text-bad' : 'text-muted'}`}><Calendar className="size-3" aria-hidden />{formatDate(task.dueDate, { day: 'numeric', month: 'short' })}</span>
        )}
        {task.attachments?.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><Paperclip className="size-3" aria-hidden />{task.attachments.length}</span>}
        {task.assignedTo && <span className="ml-auto"><Avatar name={task.assignedTo.fullName} src={task.assignedTo.avatar} size="xs" /></span>}
      </div>
    </div>
  );
}

function Board({ tasks, onOpen, onMove }) {
  const [dragged, setDragged] = useState(null);
  const [over, setOver] = useState(null);
  const grouped = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, tasks.filter((t) => t.status === s)])), [tasks]);
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      {STATUSES.map((status) => (
        <section
          key={status}
          aria-label={`${STATUS_LABELS[status]} column`}
          onDragOver={(e) => { e.preventDefault(); setOver(status); }}
          onDragLeave={() => setOver((o) => (o === status ? null : o))}
          onDrop={(e) => {
            e.preventDefault();
            setOver(null);
            const id = e.dataTransfer.getData('text/plain');
            const task = tasks.find((t) => t._id === id);
            if (task && task.status !== status) onMove(task, status);
          }}
          className={`flex min-h-48 flex-col rounded-xl border bg-surface-2/60 p-3 transition-colors ${over === status ? 'border-accent bg-accent-soft/40' : 'border-line'}`}
        >
          <header className="mb-3 flex items-center justify-between px-1">
            <h3 className="text-[13px] font-semibold">{STATUS_LABELS[status]}</h3>
            <span className="rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums text-muted">{grouped[status].length}</span>
          </header>
          <div className="flex flex-1 flex-col gap-2">
            {grouped[status].map((t) => (
              <TaskCard key={t._id} task={t} onOpen={onOpen} dragging={dragged === t._id} onDragStart={(x) => setDragged(x._id)} onDragEnd={() => { setDragged(null); setOver(null); }} />
            ))}
            {grouped[status].length === 0 && <p className="m-auto py-6 text-center text-xs text-muted">Drop tasks here</p>}
          </div>
        </section>
      ))}
    </div>
  );
}

/* --------------------------------- Page --------------------------------- */

export default function WorkspaceDetail() {
  const { workspaceId } = useParams();
  const { currentId } = useOrganisation();
  const { user } = useAuth();
  const perms = usePermissions();
  const { toast, notifyError } = useNotifications();

  const [view, setView] = useState('board');
  const [search, setSearch] = useState('');
  const [priority, setPriority] = useState('');
  const [status, setStatus] = useState('');
  const [assignee, setAssignee] = useState('');
  const [modal, setModal] = useState(null); // null | 'new' | task
  const debounced = useDebounce(search);
  const { page, limit, setPage, reset } = usePagination(10);

  const ws = useFetch(() => workApi.workspace(workspaceId), [workspaceId]);
  const members = useFetch(() => orgApi.members(currentId, { limit: 100 }), [currentId]);
  const isBoard = view === 'board';
  const tasks = useFetch(
    () => workApi.tasks(workspaceId, { search: debounced, priority, status: isBoard ? '' : status, assignedTo: assignee, page: isBoard ? 1 : page, limit: isBoard ? 100 : limit, sort: isBoard ? 'createdAt' : 'createdAt', order: 'desc' }),
    [workspaceId, debounced, priority, status, assignee, page, limit, view]
  );

  const canModify = useCallback((t) => perms.canManageTeam || idOf(t.createdBy) === user._id || idOf(t.assignedTo) === user._id, [perms.canManageTeam, user._id]);
  const items = tasks.data?.items || [];

  // Drag & drop: update the UI immediately, then persist to MongoDB through the REST API. Roll back on failure.
  async function moveTask(task, newStatus) {
    const previous = tasks.data;
    tasks.setData({ ...previous, items: previous.items.map((t) => (t._id === task._id ? { ...t, status: newStatus } : t)) });
    try {
      await workApi.setStatus(task._id, newStatus);
      toast.success(`Moved to ${STATUS_LABELS[newStatus]}`);
    } catch (err) {
      tasks.setData(previous);
      notifyError(err);
    }
  }

  const clearFilters = () => { setSearch(''); setPriority(''); setStatus(''); setAssignee(''); reset(); };
  const filtersActive = !!(debounced || priority || status || assignee);
  const memberOptions = (members.data?.items || []).map((m) => ({ value: m.userId, label: m.fullName }));

  if (ws.error && !ws.data) return <ErrorState error={ws.error} onRetry={ws.reload} title="Workspace not found" />;

  const columns = [
    { key: 'title', header: 'Task', render: (t) => <span className="font-medium">{t.title}</span> },
    { key: 'status', header: 'Status', render: (t) => <Badge tone={statusTone[t.status]} dot>{STATUS_LABELS[t.status]}</Badge> },
    { key: 'priority', header: 'Priority', render: (t) => <Badge tone={priorityTone[t.priority]}>{PRIORITY_LABELS[t.priority]}</Badge> },
    { key: 'assignedTo', header: 'Assignee', render: (t) => (t.assignedTo ? <span className="inline-flex items-center gap-2"><Avatar name={t.assignedTo.fullName} src={t.assignedTo.avatar} size="xs" />{t.assignedTo.fullName}</span> : <span className="text-muted">Unassigned</span>) },
    { key: 'dueDate', header: 'Due', render: (t) => <span className={t.isOverdue ? 'text-bad' : 'text-muted'}>{formatDate(t.dueDate)}</span> },
  ];

  return (
    <>
      <Link to={`/app/${currentId}/workspaces`} className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-fg"><ArrowLeft className="size-4" aria-hidden />All workspaces</Link>
      <PageHeader
        title={ws.loading && !ws.data ? 'Loading…' : ws.data?.workspace.name}
        description={ws.data?.workspace.description}
        actions={(
          <>
            <div className="inline-flex rounded-lg border border-line bg-surface p-0.5" role="group" aria-label="View">
              {[['board', Kanban, 'Board'], ['list', List, 'List']].map(([v, Icon, label]) => (
                <button key={v} onClick={() => { setView(v); reset(); }} aria-pressed={view === v}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium ${view === v ? 'bg-surface-2 text-fg' : 'text-muted hover:text-fg'}`}>
                  <Icon className="size-4" aria-hidden />{label}
                </button>
              ))}
            </div>
            <Button icon={Plus} onClick={() => setModal('new')}>New task</Button>
          </>
        )}
      />

      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBar value={search} onChange={(v) => { setSearch(v); reset(); }} placeholder="Search tasks…" className="w-full sm:w-64" label="Search tasks" />
        <Select aria-label="Filter by priority" value={priority} onChange={(e) => { setPriority(e.target.value); reset(); }} placeholder="All priorities" options={PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))} className="w-40" />
        {!isBoard && <Select aria-label="Filter by status" value={status} onChange={(e) => { setStatus(e.target.value); reset(); }} placeholder="All statuses" options={STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] }))} className="w-40" />}
        <Select aria-label="Filter by assignee" value={assignee} onChange={(e) => { setAssignee(e.target.value); reset(); }} placeholder="Anyone" options={memberOptions} className="w-44" />
        {filtersActive && <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>}
      </div>

      {tasks.loading && !tasks.data ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-56" />)}</div>
      ) : tasks.error && !tasks.data ? (
        <Card><ErrorState error={tasks.error} onRetry={tasks.reload} /></Card>
      ) : isBoard ? (
        <>
          {items.length === 0 && !filtersActive && (
            <Card className="mb-4"><EmptyState title="No tasks yet" description="Create the first task for this workspace." action={<Button icon={Plus} onClick={() => setModal('new')}>New task</Button>} /></Card>
          )}
          {(items.length > 0 || filtersActive) && <Board tasks={items} onOpen={setModal} onMove={moveTask} />}
          {tasks.data?.pagination.total > 100 && <p className="mt-3 text-xs text-muted">Showing the first 100 of {tasks.data.pagination.total} tasks. Use filters or list view to see the rest.</p>}
        </>
      ) : (
        <Card>
          <DataTable
            columns={columns}
            rows={items}
            loading={tasks.loading}
            error={tasks.error}
            onRetry={tasks.reload}
            onRowClick={setModal}
            caption="Tasks"
            empty={{ title: filtersActive ? 'No tasks match your filters' : 'No tasks yet', description: filtersActive ? 'Try clearing the filters.' : 'Create the first task for this workspace.', action: !filtersActive && <Button icon={Plus} onClick={() => setModal('new')}>New task</Button> }}
          />
          <Pagination pagination={tasks.data?.pagination} onPage={setPage} disabled={tasks.loading} />
        </Card>
      )}

      {modal && (
        <TaskModal
          key={modal === 'new' ? 'new' : modal._id}
          task={modal === 'new' ? null : modal}
          workspaceId={workspaceId}
          members={members.data?.items || []}
          canModify={modal === 'new' || canModify(modal)}
          canAttach={perms.hasFeature('file_attachments')}
          onClose={() => setModal(null)}
          onChanged={() => { tasks.reload(); ws.reload(); }}
        />
      )}
    </>
  );
}
