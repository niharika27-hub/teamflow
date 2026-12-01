import { Link } from 'react-router-dom';
import { Download, Lock } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { UsageBarChart } from '../../components/charts/Charts.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { billingApi, orgApi } from '../../services/endpoints.js';

export default function Usage() {
  const { currentId, current } = useOrganisation();
  const perms = usePermissions();
  const { notifyError } = useNotifications();
  const { data, loading, error, reload } = useFetch(() => billingApi.usage(currentId), [currentId]);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  const u = data?.usage;
  const apiHistory = (data?.history || []).filter((h) => h.metric === 'api_requests');
  const canExport = perms.hasFeature('data_export');
  const advanced = perms.hasFeature('advanced_analytics');

  return (
    <>
      <PageHeader
        title="Usage analytics"
        description={`Resource consumption for ${current?.name} this billing month.`}
        actions={canExport
          ? <><Button variant="secondary" icon={Download} onClick={() => orgApi.exportUsage(currentId).catch(notifyError)}>Usage CSV</Button><Button variant="secondary" icon={Download} onClick={() => orgApi.exportTasks(currentId).catch(notifyError)}>Tasks CSV</Button></>
          : <Badge tone="neutral"><Lock className="size-3" aria-hidden />Export on Pro</Badge>}
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Plan limits" description={u ? `You are on the ${u.plan} plan` : ''} />
          <div className="space-y-5 p-5">
            {loading && !u ? <Skeleton className="h-48" /> : (
              <>
                <ProgressBar label="Team members" used={u.members.used} limit={u.members.limit} />
                <ProgressBar label="Workspaces" used={u.workspaces.used} limit={u.workspaces.limit} />
                <ProgressBar label="Active tasks" used={u.activeTasks.used} limit={u.activeTasks.limit} />
                <ProgressBar label="API requests (this month)" used={u.apiRequests.used} limit={u.apiRequests.limit} />
                <ProgressBar label="Storage" used={u.storage.used} limit={u.storage.limit} unit=" MB" />
              </>
            )}
          </div>
          {perms.canManageBilling && (
            <div className="border-t border-line px-5 py-3 text-sm"><Link to={`/app/${currentId}/plans`} className="text-accent hover:underline">Need more? Compare plans →</Link></div>
          )}
        </Card>
        <Card>
          <CardHeader title="Monthly API requests" description="Metered requests per month against your plan limit (dashed line)" />
          <div className="p-5">
            {loading && !data ? <Skeleton className="h-40" /> : advanced ? (
              apiHistory.length ? <UsageBarChart data={apiHistory} limit={u.apiRequests.limit} label="Monthly API requests" /> : <p className="py-10 text-center text-sm text-muted">No usage recorded yet.</p>
            ) : (
              <div className="flex flex-col items-center gap-3 py-10 text-center">
                <Lock className="size-6 text-muted" aria-hidden />
                <p className="text-sm">Usage history charts are part of advanced analytics (Pro and Business).</p>
                {perms.canManageBilling && <Link to={`/app/${currentId}/plans`}><Button size="sm">View plans</Button></Link>}
              </div>
            )}
          </div>
        </Card>
      </div>
    </>
  );
}
