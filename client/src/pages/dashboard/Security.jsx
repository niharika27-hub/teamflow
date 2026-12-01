import { useState } from 'react';
import { Laptop } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { RowsSkeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { authApi } from '../../services/endpoints.js';
import { setAccessToken } from '../../services/api.js';
import { fieldErrors, validatePassword } from '../../utils/validators.js';
import { formatDateTime } from '../../utils/format.js';

function ChangePassword() {
  const { toast } = useNotifications();
  const [values, setValues] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const errs = {};
    if (!values.currentPassword) errs.currentPassword = 'Current password is required';
    const pw = validatePassword(values.newPassword);
    if (pw) errs.newPassword = pw;
    if (values.confirm !== values.newPassword) errs.confirm = 'Passwords do not match';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const data = await authApi.changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword });
      setAccessToken(data.accessToken);
      setValues({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed. Other sessions were signed out.');
    } catch (err) {
      setErrors({ ...fieldErrors(err), ...(err.code === 'INVALID_CURRENT_PASSWORD' ? { currentPassword: err.message } : {}) });
      if (!Object.keys(fieldErrors(err)).length && err.code !== 'INVALID_CURRENT_PASSWORD') toast.error(err.message);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader title="Change password" description="Changing your password signs out your other devices." />
      <form onSubmit={submit} noValidate className="max-w-md space-y-4 p-5">
        <Input label="Current password" type="password" autoComplete="current-password" value={values.currentPassword} onChange={set('currentPassword')} error={errors.currentPassword} />
        <Input label="New password" type="password" autoComplete="new-password" value={values.newPassword} onChange={set('newPassword')} error={errors.newPassword} />
        <Input label="Confirm new password" type="password" autoComplete="new-password" value={values.confirm} onChange={set('confirm')} error={errors.confirm} />
        <Button type="submit" loading={busy}>Update password</Button>
      </form>
    </Card>
  );
}

function Sessions() {
  const { toast, notifyError } = useNotifications();
  const { data, loading, error, reload } = useFetch(() => authApi.sessions());
  async function revoke(id) {
    try { await authApi.revokeSession(id); toast.success('Session signed out'); reload(); } catch (err) { notifyError(err); }
  }
  return (
    <Card>
      <CardHeader title="Active sessions" description="Devices currently signed in to your account." />
      {loading && !data ? <RowsSkeleton rows={2} /> : error ? <ErrorState error={error} onRetry={reload} /> : (
        <ul className="divide-y divide-line">
          {data.sessions.map((s, i) => (
            <li key={s._id} className="flex items-center gap-3 px-5 py-3.5">
              <Laptop className="size-5 shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{s.userAgent || 'Unknown device'}{i === 0 && <span className="ml-2 text-xs font-normal text-muted">(most recent)</span>}</p>
                <p className="text-xs text-muted">Signed in {formatDateTime(s.createdAt)} · expires {formatDateTime(s.expiresAt)}</p>
              </div>
              <Button variant="danger-ghost" size="sm" onClick={() => revoke(s._id)}>Sign out</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function Security() {
  return (
    <>
      <PageHeader title="Security" description="Manage your password and active sessions." />
      <div className="max-w-3xl space-y-6"><ChangePassword /><Sessions /></div>
    </>
  );
}
