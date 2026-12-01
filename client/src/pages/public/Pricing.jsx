import { Link } from 'react-router-dom';
import { Check, Minus } from 'lucide-react';
import { billingApi } from '../../services/endpoints.js';
import { useFetch } from '../../hooks/useFetch.js';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { formatNumber, formatCurrency } from '../../utils/format.js';

export const planRows = (p) => [
  ['Team members', formatNumber(p.limits.members)],
  ['Workspaces', formatNumber(p.limits.workspaces)],
  ['Active tasks', formatNumber(p.limits.activeTasks)],
  ['API requests / month', formatNumber(p.limits.apiRequests)],
  ['Analytics', p.features.analytics === 'advanced' ? 'Advanced' : 'Basic'],
  ['Audit logs', p.features.auditLogs],
  ['Data export', p.features.dataExport],
];

/** Plan cards loaded from the API so prices and limits always match what the server enforces. */
export function PricingCards({ currentPlan, busyPlan, renderAction }) {
  const { data, loading, error, reload } = useFetch(() => billingApi.plans());
  if (loading) return <div className="grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-80" />)}</div>;
  if (error) return <ErrorState error={error} onRetry={reload} title="Could not load plans" />;
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {data.plans.map((p) => {
        const popular = p.slug === 'pro';
        const isCurrent = currentPlan === p.slug;
        return (
          <Card key={p.slug} className={`flex flex-col p-6 ${popular ? 'ring-2 ring-accent' : ''}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold">{p.name}</h3>
              {popular && <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-medium text-accent">Most popular</span>}
              {isCurrent && !popular && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-medium text-muted">Current</span>}
            </div>
            <p className="mt-4 text-3xl font-semibold tracking-tight">{formatCurrency(p.price, p.currency)}<span className="text-sm font-normal text-muted"> / month</span></p>
            <ul className="mt-5 flex-1 space-y-2.5 text-sm">
              {planRows(p).map(([label, value]) => (
                <li key={label} className="flex items-center gap-2.5">
                  {value === false ? <Minus className="size-4 text-muted" aria-label="Not included" /> : <Check className="size-4 text-ok" aria-label="Included" />}
                  <span className={value === false ? 'text-muted' : ''}>{typeof value === 'boolean' ? label : `${value} ${label.toLowerCase()}`}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              {renderAction ? renderAction(p, { isCurrent, busy: busyPlan === p.slug }) : (
                <Link to="/register"><Button variant={popular ? 'primary' : 'secondary'} className="w-full">{p.price ? `Start with ${p.name}` : 'Get started free'}</Button></Link>
              )}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export default function Pricing() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
      <p className="mt-2 max-w-xl text-muted">Plans are configurable per deployment. The values below are the demonstration defaults enforced by the API.</p>
      <div className="mt-10"><PricingCards /></div>
    </section>
  );
}
