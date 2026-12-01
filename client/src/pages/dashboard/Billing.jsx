import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CreditCard, ExternalLink, Receipt } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card.jsx';
import { DataTable } from '../../components/ui/DataTable.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { Badge, statusTone } from '../../components/ui/Badge.jsx';
import { Skeleton } from '../../components/ui/Skeleton.jsx';
import { ErrorState } from '../../components/ui/States.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { billingApi } from '../../services/endpoints.js';
import { formatDate, formatMinor, formatCurrency } from '../../utils/format.js';

export default function Billing() {
  const { currentId, current, reload } = useOrganisation();
  const { toast, notifyError } = useNotifications();
  const [searchParams, setSearchParams] = useSearchParams();
  const sub = useFetch(() => billingApi.subscription(currentId), [currentId, current?.plan]);
  const inv = useFetch(() => billingApi.invoices(currentId), [currentId, current?.plan]);
  const reloadSubscription = sub.reload;
  const reloadInvoices = inv.reload;
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [portalBusy, setPortalBusy] = useState(false);
  const handledPaypalReturn = useRef('');
  const paypalSubscriptionId = searchParams.get('subscription_id');
  const paypalCheckoutSuccess = searchParams.get('provider') === 'paypal' && searchParams.get('checkout') === 'success';

  useEffect(() => {
    if (!paypalCheckoutSuccess || !paypalSubscriptionId || !currentId || handledPaypalReturn.current === paypalSubscriptionId) return undefined;
    handledPaypalReturn.current = paypalSubscriptionId;
    let active = true;
    (async () => {
      try {
        const result = await billingApi.completePaypal(currentId, { subscriptionId: paypalSubscriptionId });
        if (!active) return;
        toast.success(result.pending ? 'PayPal approval received. Subscription status is syncing.' : 'PayPal subscription updated');
        await reload();
        reloadSubscription();
        reloadInvoices();
        const cleanParams = new URLSearchParams(searchParams);
        ['provider', 'checkout', 'subscription_id', 'ba_token'].forEach((key) => cleanParams.delete(key));
        setSearchParams(cleanParams, { replace: true });
      } catch (err) {
        if (active) notifyError(err);
      }
    })();
    return () => { active = false; };
  }, [paypalCheckoutSuccess, paypalSubscriptionId, currentId, reload, reloadSubscription, reloadInvoices, searchParams, setSearchParams, toast, notifyError]);

  async function openPortal() {
    setPortalBusy(true);
    try { const { url } = await billingApi.portal(currentId); window.location.assign(url); } catch (err) { notifyError(err); } finally { setPortalBusy(false); }
  }

  if (sub.error && !sub.data) return <ErrorState error={sub.error} onRetry={sub.reload} />;
  const s = sub.data;
  const columns = [
    { key: 'paidAt', header: 'Date', render: (i) => formatDate(i.paidAt) },
    { key: 'description', header: 'Description', render: (i) => <span className="font-medium">{i.description || i.invoiceId}</span> },
    { key: 'amount', header: 'Amount', render: (i) => formatMinor(i.amount, i.currency) },
    { key: 'status', header: 'Status', render: (i) => <Badge tone={statusTone[i.status]} dot>{i.status}</Badge> },
    { key: 'link', header: 'Invoice', align: 'right', render: (i) => (i.hostedUrl ? <a href={i.hostedUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">View <ExternalLink className="size-3" aria-hidden /></a> : <span className="text-muted">—</span>) },
  ];

  return (
    <>
      <PageHeader title="Billing" description="Your subscription, next payment and invoices." />
      <Card>
        <CardHeader title="Subscription" action={<Link to={`/app/${currentId}/plans`}><Button variant="secondary" size="sm">Change plan</Button></Link>} />
        <div className="grid gap-5 p-5 sm:grid-cols-2 lg:grid-cols-4">
          {sub.loading && !s ? [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12" />) : (
            <>
              <div><p className="text-xs text-muted">Plan</p><p className="mt-1 text-lg font-semibold">{s.plan.name} <span className="text-sm font-normal text-muted">{formatCurrency(s.plan.price, s.plan.currency)}/mo</span></p></div>
              <div><p className="text-xs text-muted">Status</p><p className="mt-1.5"><Badge tone={statusTone[s.status]} dot>{s.status === 'none' ? 'free tier' : s.status.replace('_', ' ')}</Badge></p></div>
              <div><p className="text-xs text-muted">{s.cancelAtPeriodEnd ? 'Ends on' : s.status === 'trialing' ? 'Trial ends' : 'Next billing date'}</p>
                <p className="mt-1 text-sm font-medium">{formatDate(s.cancelAtPeriodEnd ? s.currentPeriodEnd : s.status === 'trialing' ? s.trialEndsAt : s.nextBillingDate)}</p></div>
              <div><p className="text-xs text-muted">Billing mode</p><p className="mt-1.5"><Badge tone={['stripe', 'paypal'].includes(s.billingMode) ? 'success' : 'warning'}>{s.billingMode}</Badge></p></div>
            </>
          )}
        </div>
        {s && (
          <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
            {s.plan.slug !== 'free' && ['stripe', 'paypal'].includes(s.billingMode) && <Button variant="secondary" icon={CreditCard} loading={portalBusy} onClick={openPortal}>{s.billingMode === 'paypal' ? 'Manage on PayPal' : 'Manage payment method'}</Button>}
            {s.plan.slug !== 'free' && !s.cancelAtPeriodEnd && <Button variant="danger-ghost" onClick={() => setConfirmCancel(true)}>Cancel subscription</Button>}
            {s.cancelAtPeriodEnd && <p className="self-center text-sm text-muted">Cancellation is scheduled for the end of the billing period.</p>}
          </div>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Invoices" description="Payment history for this organisation" />
        <DataTable columns={columns} rows={inv.data?.invoices} rowKey={(i) => i.invoiceId} loading={inv.loading} error={inv.error} onRetry={inv.reload} caption="Invoices"
          empty={{ icon: Receipt, title: 'No invoices yet', description: 'Invoices appear here after your first payment.' }} />
      </Card>

      <ConfirmDialog open={confirmCancel} title="Cancel subscription?"
        message="Your organisation will return to the Free plan. This is blocked while your usage exceeds the Free plan limits."
        confirmLabel="Cancel subscription" onClose={() => setConfirmCancel(false)}
        onConfirm={async () => { try { await billingApi.cancel(currentId); toast.success('Subscription updated'); await reload(); sub.reload(); inv.reload(); } catch (err) { notifyError(err); throw err; } }} />
    </>
  );
}
