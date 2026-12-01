import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Badge, roleTone } from '../../components/ui/Badge.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useFetch } from '../../hooks/useFetch.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { orgApi } from '../../services/endpoints.js';

/** Opened from the invitation email: /invitations/accept?token=... */
export default function AcceptInvitation() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const { status, user } = useAuth();
  const { reloadList } = useOrganisation();
  const { toast, notifyError } = useNotifications();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(null);
  const { data, loading, error, reload } = useFetch(() => orgApi.previewInvite(token), [token], { enabled: !!token });

  const here = `/invitations/accept?token=${token}`;

  async function act(kind) {
    setBusy(kind);
    try {
      if (kind === 'accept') {
        const res = await orgApi.acceptInvite(token);
        toast.success(`You joined ${res.name}`);
        await reloadList();
        navigate(`/app/${res.organisationId}`, { replace: true });
      } else {
        await orgApi.rejectInvite(token);
        toast.info('Invitation declined');
        navigate('/app', { replace: true });
      }
    } catch (err) {
      notifyError(err);
    } finally {
      setBusy(null);
    }
  }

  if (!token) return <AuthLayout title="Invitation link incomplete"><Link to="/" className="text-accent underline">Back to home</Link></AuthLayout>;
  if (loading || status === 'loading') return <AuthLayout title="Invitation"><Skeleton className="h-24" /></AuthLayout>;
  if (error) return <AuthLayout title="Invitation"><ErrorState error={error} onRetry={reload} title="Invitation not found" /></AuthLayout>;

  const inv = data.invitation;
  const mismatch = status === 'authenticated' && user.email !== inv.email;
  return (
    <AuthLayout title={`Join ${inv.organisation}`} subtitle="You have been invited to collaborate on TeamFlow.">
      <div className="space-y-4">
        <div className="rounded-lg bg-surface-2 p-3 text-sm">
          <p>Invitation for <strong>{inv.email}</strong></p>
          <p className="mt-1.5 flex items-center gap-2 text-muted">Role: <Badge tone={roleTone[inv.role]}>{inv.role}</Badge></p>
        </div>
        {inv.status !== 'pending' && <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">This invitation is {inv.status}. Ask the organisation admin to send a new one.</p>}
        {inv.status === 'pending' && status === 'guest' && (
          <>
            <p className="text-sm text-muted">Log in or create an account with <strong>{inv.email}</strong> to continue.</p>
            <div className="flex gap-2">
              <Link to="/login" state={{ from: here }} className="flex-1"><Button className="w-full">Log in</Button></Link>
              <Link to="/register" className="flex-1"><Button variant="secondary" className="w-full">Register</Button></Link>
            </div>
          </>
        )}
        {inv.status === 'pending' && status === 'authenticated' && (mismatch ? (
          <p role="alert" className="rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">You are signed in as {user.email}. Log in with {inv.email} to accept this invitation.</p>
        ) : (
          <div className="flex gap-2">
            <Button className="flex-1" loading={busy === 'accept'} disabled={!!busy} onClick={() => act('accept')}>Accept invitation</Button>
            <Button variant="secondary" className="flex-1" loading={busy === 'reject'} disabled={!!busy} onClick={() => act('reject')}>Decline</Button>
          </div>
        ))}
      </div>
    </AuthLayout>
  );
}
