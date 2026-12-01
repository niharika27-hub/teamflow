import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card.jsx';
import { Input, Select, Textarea } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { orgApi } from '../../services/endpoints.js';
import { fieldErrors } from '../../utils/validators.js';

export default function OrgSettings() {
  const { currentId, current, reload } = useOrganisation();
  const perms = usePermissions();
  const { user } = useAuth();
  const { toast, notifyError } = useNotifications();
  const navigate = useNavigate();
  const [values, setValues] = useState({ name: current.name, description: current.description || '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [transferTo, setTransferTo] = useState('');
  const [transferOpen, setTransferOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [dangerBusy, setDangerBusy] = useState(false);
  const members = useFetch(() => orgApi.members(currentId, { limit: 100 }), [currentId], { enabled: perms.isOwner });

  async function save(e) {
    e.preventDefault();
    if (values.name.trim().length < 2) return setErrors({ name: 'Name must be at least 2 characters' });
    setErrors({});
    setBusy(true);
    try { await orgApi.update(currentId, { name: values.name.trim(), description: values.description }); await reload(); toast.success('Settings saved'); } catch (err) { setErrors(fieldErrors(err)); notifyError(err); } finally { setBusy(false); }
    return undefined;
  }

  async function uploadLogo(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setLogoBusy(true);
    try { await orgApi.uploadLogo(currentId, file); await reload(); toast.success('Logo updated'); } catch (err) { notifyError(err); } finally { setLogoBusy(false); }
  }

  async function transfer() {
    setDangerBusy(true);
    try { await orgApi.transfer(currentId, transferTo); toast.success('Ownership transferred'); setTransferOpen(false); await reload(); } catch (err) { notifyError(err); } finally { setDangerBusy(false); }
  }

  async function remove() {
    setDangerBusy(true);
    try { await orgApi.remove(currentId); toast.success('Organisation deleted'); await reload(); navigate('/app', { replace: true }); } catch (err) { notifyError(err); setDangerBusy(false); }
  }

  const candidates = (members.data?.items || []).filter((m) => m.userId !== user._id);
  return (
    <>
      <PageHeader title="Organisation settings" description="Name, description and logo shown across the app." />
      <Card>
        <CardHeader title="General" />
        <form onSubmit={save} noValidate className="space-y-5 p-5">
          <div className="flex items-center gap-4">
            <Avatar name={current.name} src={current.logo} kind="logos" size="lg" square />
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2 has-[:disabled]:opacity-50">
              <Upload className="size-4" aria-hidden />{logoBusy ? 'Uploading…' : 'Upload logo'}
              <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={uploadLogo} disabled={logoBusy} aria-label="Upload organisation logo" />
            </label>
            <p className="text-xs text-muted">PNG, JPG or WebP, up to 2 MB.</p>
          </div>
          <Input label="Organisation name" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} error={errors.name} />
          <Textarea label="Description" value={values.description} onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} error={errors.description} />
          <p className="text-xs text-muted">URL slug: <code>{current.slug}</code></p>
          <div className="flex justify-end"><Button type="submit" loading={busy}>Save changes</Button></div>
        </form>
      </Card>

      {perms.isOwner && (
        <Card className="mt-6 border-bad/30">
          <CardHeader title="Danger zone" description="Only the organisation owner can do this." />
          <div className="divide-y divide-line">
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div><p className="text-sm font-medium">Transfer ownership</p><p className="text-[13px] text-muted">Make another member the owner. You will become an admin.</p></div>
              <Button variant="secondary" onClick={() => setTransferOpen(true)} disabled={!candidates.length}>Transfer…</Button>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div><p className="text-sm font-medium">Delete organisation</p><p className="text-[13px] text-muted">Permanently deletes members, workspaces, tasks and files.</p></div>
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>Delete…</Button>
            </div>
          </div>
        </Card>
      )}

      <Modal open={transferOpen} onClose={() => setTransferOpen(false)} title="Transfer ownership" size="sm"
        footer={<><Button variant="secondary" onClick={() => setTransferOpen(false)}>Cancel</Button><Button onClick={transfer} loading={dangerBusy} disabled={!transferTo}>Transfer ownership</Button></>}>
        <Select label="New owner" value={transferTo} onChange={(e) => setTransferTo(e.target.value)} placeholder="Choose a member" options={candidates.map((m) => ({ value: m.userId, label: `${m.fullName} (${m.email})` }))} />
      </Modal>
      <Modal open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Delete organisation" size="sm"
        footer={<><Button variant="secondary" onClick={() => setDeleteOpen(false)}>Cancel</Button><Button variant="danger" onClick={remove} loading={dangerBusy} disabled={typed !== current.name}>Delete forever</Button></>}>
        <p className="mb-3 text-sm text-muted">This cannot be undone. Type <strong className="text-fg">{current.name}</strong> to confirm.</p>
        <Input aria-label="Type the organisation name to confirm" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </Modal>
    </>
  );
}
