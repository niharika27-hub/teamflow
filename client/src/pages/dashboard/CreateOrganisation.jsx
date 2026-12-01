import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button.jsx';
import { Input, Textarea } from '../../components/ui/Input.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { Logo } from '../../components/layout/Shell.jsx';
import { ThemeToggle, UserMenu } from '../../components/layout/TopbarParts.jsx';
import { Toaster } from '../../components/ui/Toaster.jsx';
import { orgApi } from '../../services/endpoints.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { useFetch } from '../../hooks/useFetch.js';
import { fieldErrors } from '../../utils/validators.js';
import { formatDate } from '../../utils/format.js';

export default function CreateOrganisation() {
  const navigate = useNavigate();
  const { orgs, reloadList } = useOrganisation();
  const { toast, notifyError } = useNotifications();
  const { data: invitationData, loading: invitationsLoading, error: invitationsError, reload: reloadInvitations } =
    useFetch(() => orgApi.receivedInvitations(), []);
  const [values, setValues] = useState({ name: '', description: '' });
  const [errors, setErrors] = useState({});
  const [invitation, setInvitation] = useState('');
  const [invitationError, setInvitationError] = useState('');
  const [busy, setBusy] = useState(false);
  const [busyInvitation, setBusyInvitation] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    if (values.name.trim().length < 2) return setErrors({ name: 'Name must be at least 2 characters' });
    setErrors({});
    setBusy(true);
    try {
      const data = await orgApi.create({ name: values.name.trim(), description: values.description.trim() });
      await reloadList();
      toast.success('Organisation created');
      navigate(`/app/${data.organisation.id}`, { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) toast.error(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  function onJoinSubmit(e) {
    e.preventDefault();
    const value = invitation.trim();
    if (!value) {
      setInvitationError('Enter an invitation link or token');
      return;
    }

    let token = value;
    const isLink = value.includes('://') || value.startsWith('/') || value.startsWith('?');
    try {
      const parsed = new URL(value, window.location.origin);
      token = parsed.searchParams.get('token') || (isLink ? '' : value);
    } catch {
      token = '';
    }

    if (!token) {
      setInvitationError('Enter a valid invitation link or token');
      return;
    }
    navigate(`/invitations/accept?token=${encodeURIComponent(token)}`);
  }

  async function respondToInvitation(inv, accept) {
    setBusyInvitation(inv.id);
    try {
      if (accept) {
        const data = await orgApi.acceptReceivedInvitation(inv.id);
        toast.success(`You joined ${data.name}`);
        await reloadList();
        navigate(`/app/${data.organisationId}`, { replace: true });
      } else {
        await orgApi.rejectReceivedInvitation(inv.id);
        toast.info(`Invitation to ${inv.organisation} declined`);
        await reloadInvitations();
      }
    } catch (err) {
      notifyError(err);
    } finally {
      setBusyInvitation(null);
    }
  }

  const invitations = invitationData?.invitations || [];

  return (
    <div className="min-h-screen bg-bg">
      <header className="flex h-14 items-center justify-between border-b border-line bg-surface px-4 sm:px-6">
        <Logo />
        <div className="flex items-center gap-2"><ThemeToggle /><UserMenu /></div>
      </header>
      <main className="mx-auto max-w-md px-4 py-14">
        <h1 className="text-2xl font-semibold tracking-tight">{orgs.length ? 'Create another organisation' : 'Create your organisation'}</h1>
        <p className="mt-1.5 text-sm text-muted">An organisation holds your team, workspaces and subscription. You can create several.</p>
        <Card className="mt-6 p-6">
          <form onSubmit={onSubmit} noValidate className="space-y-4">
            <Input label="Organisation name" value={values.name} onChange={(e) => setValues((v) => ({ ...v, name: e.target.value }))} error={errors.name} placeholder="Acme Inc." autoFocus />
            <Textarea label="Description (optional)" value={values.description} onChange={(e) => setValues((v) => ({ ...v, description: e.target.value }))} error={errors.description} />
            <div className="flex justify-end gap-2">
              {orgs.length > 0 && <Button variant="secondary" onClick={() => navigate(-1)}>Cancel</Button>}
              <Button type="submit" loading={busy}>Create organisation</Button>
            </div>
          </form>
        </Card>
        <Card className="mt-6 p-6">
          <h2 className="text-sm font-semibold">Invitations sent to you</h2>
          <p className="mt-1 text-sm text-muted">Join an organisation that has invited your account.</p>
          {invitationsLoading ? (
            <p role="status" className="mt-4 text-sm text-muted">Checking for invitations…</p>
          ) : invitationsError ? (
            <ErrorState error={invitationsError} onRetry={reloadInvitations} />
          ) : invitations.length ? (
            <ul className="mt-4 divide-y divide-line">
              {invitations.map((inv) => (
                <li key={inv.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-medium">{inv.organisation}</p>
                    <p className="mt-1 text-xs text-muted">
                      Invited by {inv.invitedBy} · {inv.role} · Expires {formatDate(inv.expiresAt)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      loading={busyInvitation === inv.id}
                      disabled={!!busyInvitation}
                      onClick={() => respondToInvitation(inv, true)}
                    >
                      Join
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={!!busyInvitation}
                      onClick={() => respondToInvitation(inv, false)}
                    >
                      Decline
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-4 text-sm text-muted">No pending invitations found for your account.</p>
          )}
        </Card>
        <div className="my-6 flex items-center gap-3 text-xs text-muted" aria-hidden="true">
          <span className="h-px flex-1 bg-line" />
          or
          <span className="h-px flex-1 bg-line" />
        </div>
        <Card className="p-6">
          <h2 className="text-sm font-semibold">Join an organisation</h2>
          <p className="mt-1 text-sm text-muted">Have an invitation? Use the link from your email or paste its token.</p>
          <form onSubmit={onJoinSubmit} noValidate className="mt-4 space-y-4">
            <Input
              label="Invitation link or token"
              value={invitation}
              onChange={(e) => { setInvitation(e.target.value); setInvitationError(''); }}
              error={invitationError}
              placeholder="Paste your invitation link or token"
              autoComplete="off"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="secondary">Join organisation</Button>
            </div>
          </form>
        </Card>
      </main>
      <Toaster />
    </div>
  );
}
