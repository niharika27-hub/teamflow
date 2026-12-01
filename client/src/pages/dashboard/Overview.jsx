import { Link } from 'react-router-dom';
import { Activity, CheckCircle2, CreditCard, FolderKanban, ListChecks, Users, Zap } from 'lucide-react';
import { Card, CardHeader, PageHeader, StatCard } from '../../components/ui/Card.jsx';
import { CardSkeleton, Skeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState, EmptyState } from '../../components/ui/States.jsx';
import { ProgressBar } from '../../components/ui/ProgressBar.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { TaskStatusChart, WeeklyActivityChart } from '../../components/charts/Charts.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { orgApi } from '../../services/endpoints.js';
import { actionLabel, formatNumber, timeAgo } from '../../utils/format.js';

export default function Overview() {
  const { currentId, current } = useOrganisation();
  const { canViewUsage } = usePermissions();
  const { data, loading, error, reload } = useFetch(() => orgApi.dashboard(currentId), [currentId]);

  if (error && !data) return <ErrorState error={error} onRetry={reload} />;
  const d = data;
  return (
    <>
      <PageHeader title={current?.name || 'Dashboard'} description="Live overview of your team, tasks and plan usage." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {loading && !d ? [0, 1, 2, 3].map((i) => <CardSkeleton key={i} />) : (
          <>
            <StatCard label="Team members" value={formatNumber(d.stats.members)} icon={Users} hint={`of ${formatNumber(d.usage.members.limit)} allowed`} />
            <StatCard label="Active workspaces" value={formatNumber(d.stats.activeWorkspaces)} icon={FolderKanban} hint={`of ${formatNumber(d.usage.workspaces.limit)} allowed`} />
            <StatCard label="Total tasks" value={formatNumber(d.stats.totalTasks)} icon={ListChecks} hint={`${formatNumber(d.usage.activeTasks.used)} active`} />
            <StatCard label="Completed tasks" value={formatNumber(d.stats.completedTasks)} icon={CheckCircle2} hint={d.stats.totalTasks ? `${Math.round((d.stats.completedTasks / d.stats.totalTasks) * 100)}% completion` : 'No tasks yet'} />
          </>
        )}
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-3">
        {loading && !d ? [0, 1, 2].map((i) => <CardSkeleton key={i} />) : (
          <>
            <StatCard label="Current subscription" value={<span className="capitalize">{d.subscription.planName}</span>} icon={CreditCard}
              hint={<span className="flex items-center gap-2"><Badge tone={d.subscription.status === 'active' ? 'success' : d.subscription.status === 'past_due' ? 'danger' : 'neutral'}>{d.subscription.status === 'none' ? 'free tier' : d.subscription.status.replace('_', ' ')}</Badge></span>} />
            <StatCard label="API requests this month" value={formatNumber(d.stats.apiRequestsThisMonth)} icon={Zap} hint={`${d.usage.apiRequests.percent}% of ${formatNumber(d.usage.apiRequests.limit)}`} />
            <StatCard label="Quota remaining" value={formatNumber(d.stats.apiQuotaRemaining)} icon={Activity} hint="API requests left this month" />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-2">
          <CardHeader title="Task completion" description="Tasks by status" />
          <div className="p-5">{loading && !d ? <Skeleton className="h-36" /> : d.stats.totalTasks === 0
            ? <EmptyState title="No tasks yet" description="Create a workspace and add tasks to see progress here." action={<Link to={`/app/${currentId}/workspaces`} className="text-sm text-accent underline">Go to workspaces</Link>} />
            : <TaskStatusChart data={d.charts.taskStatus} />}</div>
        </Card>
        <Card className="lg:col-span-3">
          <CardHeader title="Weekly activity" description="Tasks created and completed in the last 7 days" />
          <div className="p-5">{loading && !d ? <Skeleton className="h-44" /> : <WeeklyActivityChart data={d.charts.weeklyActivity} />}</div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="Plan usage" description="Consumption against your plan limits" action={canViewUsage && <Link to={`/app/${currentId}/usage`} className="text-[13px] text-accent hover:underline">Details</Link>} />
          <div className="space-y-4 p-5">
            {loading && !d ? <Skeleton className="h-32" /> : (
              <>
                <ProgressBar label="Team members" used={d.usage.members.used} limit={d.usage.members.limit} />
                <ProgressBar label="Workspaces" used={d.usage.workspaces.used} limit={d.usage.workspaces.limit} />
                <ProgressBar label="Active tasks" used={d.usage.activeTasks.used} limit={d.usage.activeTasks.limit} />
                <ProgressBar label="API requests (month)" used={d.usage.apiRequests.used} limit={d.usage.apiRequests.limit} />
              </>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="Recent activity" description="What your team has been doing" />
          {loading && !d ? <div className="p-5"><Skeleton className="h-32" /></div> : d.recentActivity.length === 0 ? (
            <EmptyState icon={Activity} title="No activity yet" />
          ) : (
            <ul className="divide-y divide-line">
              {d.recentActivity.map((a) => (
                <li key={a.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <Avatar name={a.actor?.fullName || '?'} size="sm" />
                  <span className="min-w-0 flex-1"><strong className="font-medium">{a.actor?.fullName || 'Someone'}</strong> <span className="text-muted">{actionLabel(a.action)}</span></span>
                  <span className="shrink-0 text-xs text-muted">{timeAgo(a.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
