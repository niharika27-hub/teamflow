import { useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { PageHeader } from '../../components/ui/Card.jsx';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.jsx';
import { PricingCards } from '../public/Pricing.jsx';
import { useFetch } from '../../hooks/useFetch.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { billingApi } from '../../services/endpoints.js';
import { formatDate } from '../../utils/format.js';

const RANK = { free: 0, pro: 1, business: 2 };

export default function Plans() {
  const { currentId, current, reload } = useOrganisation();
  const { canManageBilling } = usePermissions();
  const { toast, notifyError } = useNotifications();
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null); // plan being switched to
  const sub = useFetch(() => billingApi.subscription(currentId), [currentId, current?.plan]);

  async function choose(plan, trial = false) {
    setBusy(plan.slug + (trial ? ':trial' : ''));
    try {
      const res = await billingApi.checkout(currentId, { plan: plan.slug, trial });
      if (res.url) { window.location.assign(res.url); return; } // Hosted provider approval
      toast.success(res.simulated ? `Switched to ${plan.name} (simulated billing)` : res.updated ? 'Plan change submitted. It will apply in a moment.' : 'Subscription updated');
      await reload();
      sub.reload();
    } catch (err) {
      notifyError(err);
      throw err;
    } finally {
      setBusy(null);
    }
  }

  const mode = sub.data?.billingMode;
  const trialUsed = !!current?.trialEndsAt;

  return (
    <>
      <PageHeader title="Plans" description="Pick the plan that fits your team. You can change it at any time." />
      {mode === 'simulator' && (
        <div role="note" className="mb-5 flex items-start gap-2.5 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <p><strong>Development billing simulator.</strong> Plan changes are applied instantly and no payment is taken. It is disabled in production.</p>
        </div>
      )}
      {mode === 'paypal' && sub.data?.paypalEnvironment === 'sandbox' && (
        <div role="note" className="mb-5 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-sm text-warn">
          PayPal Sandbox is active. Test transactions do not charge real money.
        </div>
      )}
      {mode === 'unavailable' && (
        <div role="note" className="mb-5 rounded-lg border border-line bg-surface-2 px-4 py-3 text-sm text-muted">Billing is not configured on this server, so plan changes are unavailable.</div>
      )}
      <PricingCards
        currentPlan={current?.plan}
        busyPlan={busy?.split(':')[0]}
        renderAction={(p, { isCurrent }) => {
          if (isCurrent) return <Button variant="secondary" className="w-full" disabled>Current plan</Button>;
          if (!canManageBilling) return <Button variant="secondary" className="w-full" disabled>Owner can change plan</Button>;
          const down = RANK[p.slug] < RANK[current?.plan];
          return (
            <div className="space-y-2">
              <Button className="w-full" variant={down ? 'secondary' : 'primary'} loading={busy === p.slug} disabled={mode === 'unavailable' || !!busy}
                onClick={() => (down ? setConfirm(p) : choose(p).catch(() => {}))}>
                {down ? (p.slug === 'free' ? 'Downgrade to Free' : `Downgrade to ${p.name}`) : `Upgrade to ${p.name}`}
              </Button>
              {!down && p.price > 0 && !trialUsed && current?.plan === 'free' && (
                <Button className="w-full" variant="ghost" loading={busy === `${p.slug}:trial`} disabled={mode === 'unavailable' || !!busy} onClick={() => choose(p, true).catch(() => {})}>Start free trial</Button>
              )}
            </div>
          );
        }}
      />
      {current?.trialEndsAt && current.subscriptionStatus === 'trialing' && <p className="mt-4 text-sm text-muted">Your trial ends on {formatDate(current.trialEndsAt)}.</p>}
      <ConfirmDialog open={!!confirm} danger title={`Downgrade to ${confirm?.name}?`}
        message="You will lose access to features that are not part of the lower plan. The change is blocked if your current usage exceeds the new limits."
        confirmLabel="Downgrade" onClose={() => setConfirm(null)} onConfirm={() => choose(confirm)} />
    </>
  );
}
