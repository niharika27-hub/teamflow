import { Navigate } from 'react-router-dom';
import { useOrganisation } from '../hooks/useOrganisation.js';
import { FullPageLoader } from './guards.jsx';
import { ErrorState } from '../components/ui/States.jsx';

/** /app: send the user to their last-used organisation, or to the "create organisation" page. */
export default function AppHome() {
  const { status, orgs, error, reloadList } = useOrganisation();
  if (status === 'idle' || status === 'loading') return <FullPageLoader />;
  if (status === 'error') return <div className="pt-24"><ErrorState error={error} onRetry={reloadList} /></div>;
  if (!orgs.length) return <Navigate to="/app/new" replace />;
  let last = null;
  try { last = localStorage.getItem('tf_last_org'); } catch { /* ignore */ }
  const target = orgs.find((o) => o.id === last) || orgs[0];
  return <Navigate to={`/app/${target.id}`} replace />;
}
