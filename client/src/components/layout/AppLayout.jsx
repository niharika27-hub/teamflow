import { Link } from 'react-router-dom';
import { Activity, AlertTriangle, BarChart3, Bell, Building2, CreditCard, FileClock, FolderKanban, Gauge, LayoutDashboard, Mail, Settings, ShieldCheck, Sparkles, User, Users } from 'lucide-react';
import { Shell } from './Shell.jsx';
import { GlobalSearch, OrgSwitcher } from './TopbarParts.jsx';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { ErrorState } from '../ui/States.jsx';
import { Button } from '../ui/Button.jsx';
import { Badge } from '../ui/Badge.jsx';
import { FullPageLoader } from '../../routes/guards.jsx';
import { formatDate } from '../../utils/format.js';

const labels = { app: 'Home', 'audit-logs': 'Audit logs', account: 'Account' };

function Banner({ org, base, canBilling }) {
  if (!org) return null;
  let msg = null;
  let tone = 'bg-warn-soft text-warn';
  if (org.subscriptionStatus === 'past_due') { msg = 'Your last payment failed. Update your payment method to keep your plan.'; tone = 'bg-bad-soft text-bad'; }
  else if (org.subscriptionStatus === 'trialing' && org.trialEndsAt) msg = `Trial active until ${formatDate(org.trialEndsAt)}.`;
  if (!msg) return null;
  return (
    <div className={`flex items-center justify-center gap-3 px-4 py-2 text-[13px] ${tone}`} role="status">
      <AlertTriangle className="size-4" aria-hidden />
      <span>{msg}</span>
      {canBilling && <Link to={`${base}/billing`} className="font-medium underline">Manage billing</Link>}
    </div>
  );
}

/** Organisation area: sidebar + top bar. Navigation items are filtered by the member's role. */
export function AppLayout() {
  const { status, current, currentId, error, reload } = useOrganisation();
  const perms = usePermissions();
  const base = `/app/${currentId}`;

  if (error && !current) {
    return (
      <div className="mx-auto max-w-md pt-24">
        <ErrorState title="Organisation unavailable" error={error} onRetry={reload} />
        <div className="text-center"><Link to="/app"><Button variant="secondary">Choose another organisation</Button></Link></div>
      </div>
    );
  }
  if (status === 'loading' || !current || current.id !== currentId) return <FullPageLoader />;

  const sections = [
    {
      items: [
        { to: base, label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: `${base}/workspaces`, label: 'Workspaces', icon: FolderKanban },
        { to: `${base}/team`, label: 'Team', icon: Users },
      ],
    },
    ...(perms.canManageTeam ? [{
      title: 'Manage',
      items: [
        { to: `${base}/invitations`, label: 'Invitations', icon: Mail },
        { to: `${base}/usage`, label: 'Usage', icon: BarChart3 },
        { to: `${base}/audit-logs`, label: 'Audit logs', icon: FileClock },
        { to: `${base}/settings`, label: 'Organisation', icon: Building2 },
      ],
    }] : []),
    {
      title: 'Billing',
      items: [
        { to: `${base}/plans`, label: 'Plans', icon: Sparkles },
        ...(perms.canManageBilling ? [{ to: `${base}/billing`, label: 'Billing', icon: CreditCard }] : []),
      ],
    },
    {
      title: 'Account',
      items: [
        { to: `${base}/notifications`, label: 'Notifications', icon: Bell },
        { to: `${base}/account/profile`, label: 'Profile', icon: User },
        { to: `${base}/account/security`, label: 'Security', icon: ShieldCheck },
      ],
    },
    ...(perms.isSuperAdmin ? [{ title: 'Platform', items: [{ to: '/admin', label: 'Admin console', icon: Gauge }] }] : []),
  ];

  return (
    <Shell
      sections={sections}
      breadcrumbLabels={labels}
      sidebarHeader={(collapsed) => <OrgSwitcher collapsed={collapsed} />}
      sidebarFooter={(collapsed) => !collapsed && (
        <div className="flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-xs">
          <span className="text-muted">Plan</span>
          <Badge tone="accent">{current.plan}</Badge>
        </div>
      )}
      topbarCenter={<GlobalSearch />}
      banner={<Banner org={current} base={base} canBilling={perms.canManageBilling} />}
    />
  );
}

const adminLabels = { admin: 'Admin', 'feature-flags': 'Feature flags', 'audit-logs': 'Audit logs', health: 'System health' };

/** Platform administration area (super admin only). */
export function AdminLayout() {
  const sections = [
    {
      title: 'Platform',
      items: [
        { to: '/admin', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/admin/users', label: 'Users', icon: Users },
        { to: '/admin/organisations', label: 'Organisations', icon: Building2 },
        { to: '/admin/subscriptions', label: 'Subscriptions', icon: CreditCard },
        { to: '/admin/feature-flags', label: 'Feature flags', icon: Settings },
        { to: '/admin/audit-logs', label: 'Audit logs', icon: FileClock },
        { to: '/admin/health', label: 'System health', icon: Activity },
      ],
    },
    { title: 'App', items: [{ to: '/app', label: 'Back to app', icon: LayoutDashboard }] },
  ];
  return <Shell sections={sections} breadcrumbLabels={adminLabels} sidebarHeader={() => <Badge tone="danger" className="w-full justify-center py-1">Super admin</Badge>} />;
}
