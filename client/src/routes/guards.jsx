import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Lock, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth.js';
import { useOrganisation } from '../hooks/useOrganisation.js';
import { EmptyState } from '../components/ui/States.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';

export function FullPageLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg" role="status" aria-label="Loading">
      <div className="space-y-3"><Skeleton className="h-4 w-40" /><Skeleton className="h-4 w-28" /></div>
    </div>
  );
}

/** Redirects guests to /login (remembering where they wanted to go). */
export function ProtectedRoute({ children }) {
  const { status } = useAuth();
  const location = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'guest') return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  return children || <Outlet />;
}

/** Public pages such as /login: signed-in users are sent to the app instead. */
export function GuestRoute({ children }) {
  const { status } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') return <Navigate to="/app" replace />;
  return children || <Outlet />;
}

/** Only the platform super admin may see /admin (the API enforces this too). */
export function SuperAdminRoute({ children }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'guest') return <Navigate to="/login" replace />;
  if (user?.globalRole !== 'superadmin') {
    return <div className="mx-auto max-w-md pt-24"><EmptyState icon={Lock} title="Admin access required" description="You do not have permission to view the platform administration area." action={<Link to="/app"><Button variant="secondary">Back to app</Button></Link>} /></div>;
  }
  return children || <Outlet />;
}

/** Hides a page from roles that cannot use it (UX only - the API enforces roles). */
export function RoleGuard({ roles, children }) {
  const { role, current } = useOrganisation();
  if (!current) return null;
  if (!roles.includes(role)) {
    return <EmptyState icon={Lock} title="You do not have access to this page" description={`This area requires one of these roles: ${roles.join(', ')}. Your role is ${role}.`} />;
  }
  return children;
}

/** Shows an upgrade prompt when the feature is not enabled for the organisation's plan/flags. */
export function FeatureGuard({ feature, title = 'This feature is not available', children }) {
  const { features, current, currentId, role } = useOrganisation();
  if (!current) return null;
  if (!features.includes(feature)) {
    return (
      <EmptyState
        icon={Sparkles}
        title={title}
        description="It is not included in your current plan (or has been disabled by the platform). Upgrade to unlock it."
        action={role === 'owner' ? <Link to={`/app/${currentId}/plans`}><Button>View plans</Button></Link> : null}
      />
    );
  }
  return children;
}
