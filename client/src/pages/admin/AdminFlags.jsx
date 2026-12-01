import { useState } from 'react';
import { Plus, ToggleRight } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, PageHeader } from '../../components/ui/Card.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { RowsSkeleton } from '../../components/ui/Skeleton.jsx';
import { EmptyState, ErrorState } from '../../components/ui/States.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { adminApi } from '../../services/endpoints.js';
import { fieldErrors } from '../../utils/validators.js';

const PLANS = ['free', 'pro', 'business'];

function PlanChecks({ value, onChange, idPrefix }) {
  return (
    <fieldset className="flex flex-wrap gap-4">
      <legend className="sr-only">Allowed plans</legend>
      {PLANS.map((p) => (
        <label key={p} className="flex items-center gap-2 text-sm capitalize">
          <input type="checkbox" id={`${idPrefix}-${p}`} checked={value.includes(p)} onChange={(e) => onChange(e.target.checked ? [...value, p] : value.filter((x) => x !== p))} className="size-4 rounded border-line accent-[var(--accent)]" />
          {p}
        </label>
      ))}
    </fieldset>
  );
}

function FlagCard({ flag, onSaved }) {
  const { toast, notifyError } = useNotifications();
  const [rollout, setRollout] = useState(flag.rolloutPercentage);
  const [plans, setPlans] = useState(flag.enabledForPlans);
  const [busy, setBusy] = useState(false);
  const dirty = rollout !== flag.rolloutPercentage || plans.join() !== flag.enabledForPlans.join();

  async function patch(body, message) {
    setBusy(true);
    try { await adminApi.updateFlag(flag._id, body); toast.success(message); onSaved(); } catch (err) { notifyError(err); } finally { setBusy(false); }
  }

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2"><code className="text-sm font-semibold">{flag.key}</code><Badge tone={flag.enabled ? 'success' : 'neutral'} dot>{flag.enabled ? 'Enabled' : 'Disabled'}</Badge></div>
          <p className="mt-1 text-[13px] text-muted">{flag.description || 'No description'}</p>
        </div>
        <button role="switch" aria-checked={flag.enabled} aria-label={`${flag.enabled ? 'Disable' : 'Enable'} ${flag.key}`} disabled={busy}
          onClick={() => patch({ enabled: !flag.enabled }, `${flag.key} ${flag.enabled ? 'disabled' : 'enabled'}`)}
          className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60 ${flag.enabled ? 'bg-accent' : 'bg-line'}`}>
          <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow transition-all ${flag.enabled ? 'left-[22px]' : 'left-0.5'}`} />
        </button>
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-2 text-[13px] font-medium">Available on plans</p>
          <PlanChecks value={plans} onChange={setPlans} idPrefix={flag._id} />
        </div>
        <div>
          <label htmlFor={`${flag._id}-rollout`} className="mb-2 flex justify-between text-[13px] font-medium"><span>Rollout</span><span className="tabular-nums text-muted">{rollout}% of organisations</span></label>
          <input id={`${flag._id}-rollout`} type="range" min="0" max="100" step="5" value={rollout} onChange={(e) => setRollout(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
        </div>
      </div>
      {dirty && <div className="mt-4 flex justify-end gap-2"><Button variant="secondary" size="sm" onClick={() => { setRollout(flag.rolloutPercentage); setPlans(flag.enabledForPlans); }}>Reset</Button><Button size="sm" loading={busy} onClick={() => patch({ rolloutPercentage: rollout, enabledForPlans: plans }, 'Flag updated')}>Save</Button></div>}
    </Card>
  );
}

export default function AdminFlags() {
  const { toast, notifyError } = useNotifications();
  const { data, loading, error, reload } = useFetch(() => adminApi.flags());
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ key: '', description: '', enabledForPlans: ['pro', 'business'], rolloutPercentage: 100 });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function create(e) {
    e.preventDefault();
    if (!/^[a-z0-9_]+$/.test(values.key)) return setErrors({ key: 'Use lowercase letters, numbers and underscores only' });
    setBusy(true);
    try { await adminApi.createFlag({ ...values, enabled: false }); toast.success('Feature flag created (disabled)'); setOpen(false); setValues({ key: '', description: '', enabledForPlans: ['pro', 'business'], rolloutPercentage: 100 }); reload(); } catch (err) { setErrors(fieldErrors(err)); if (err.code === 'DUPLICATE') setErrors({ key: 'A flag with this key already exists' }); else notifyError(err); } finally { setBusy(false); }
    return undefined;
  }

  return (
    <>
      <PageHeader title="Feature flags" description="Turn features on or off without redeploying. Rollout is deterministic per organisation."
        actions={<Button icon={Plus} onClick={() => { setOpen(true); setErrors({}); }}>New flag</Button>} />
      {loading && !data ? <Card><RowsSkeleton /></Card> : error && !data ? <Card><ErrorState error={error} onRetry={reload} /></Card> : data.flags.length === 0 ? (
        <Card><EmptyState icon={ToggleRight} title="No feature flags" /></Card>
      ) : <div className="space-y-4">{data.flags.map((f) => <FlagCard key={`${f._id}-${f.updatedAt}`} flag={f} onSaved={reload} />)}</div>}

      <Modal open={open} onClose={() => setOpen(false)} title="New feature flag" description="New flags start disabled."
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="submit" form="flag-form" loading={busy}>Create flag</Button></>}>
        <form id="flag-form" onSubmit={create} noValidate className="space-y-4">
          <Input label="Key" value={values.key} onChange={(e) => setValues((v) => ({ ...v, key: e.target.value }))} error={errors.key} placeholder="beta_reports" />
          <Input label="Description" value={values.description} onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} />
          <div><p className="mb-2 text-[13px] font-medium">Available on plans</p><PlanChecks value={values.enabledForPlans} onChange={(p) => setValues((v) => ({ ...v, enabledForPlans: p }))} idPrefix="new" /></div>
          <Input label="Rollout %" type="number" min="0" max="100" value={values.rolloutPercentage} onChange={(e) => setValues((v) => ({ ...v, rolloutPercentage: Number(e.target.value) }))} error={errors.rolloutPercentage} />
        </form>
      </Modal>
    </>
  );
}
