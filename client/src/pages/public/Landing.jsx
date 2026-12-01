import { Link } from 'react-router-dom';
import { ArrowRight, BarChart3, CreditCard, FileClock, FolderKanban, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';
import { PricingCards } from './Pricing.jsx';
import { useAuth } from '../../hooks/useAuth.js';

const features = [
  { icon: Users, title: 'Teams & roles', text: 'Invite members by email and control what owners, admins and members can do.' },
  { icon: FolderKanban, title: 'Workspaces & tasks', text: 'Kanban boards with drag and drop, priorities, due dates and file attachments.' },
  { icon: CreditCard, title: 'Subscriptions', text: 'Free, Pro and Business plans with Stripe Checkout and a customer portal.' },
  { icon: BarChart3, title: 'Usage & limits', text: 'Live usage meters and plan limits enforced on the server, not just the UI.' },
  { icon: FileClock, title: 'Audit trail', text: 'Every important action is recorded and filterable by user, action and date.' },
  { icon: ShieldCheck, title: 'Secure by default', text: 'JWT sessions, refresh rotation, email sign-in codes and strict tenant isolation.' },
];

/** Decorative product illustration built from the same UI primitives (not real data). */
function Illustration() {
  const cols = [
    { t: 'To Do', c: ['Design pricing page', 'Write onboarding copy'] },
    { t: 'In Progress', c: ['Stripe webhooks'] },
    { t: 'Completed', c: ['Set up CI pipeline', 'Audit log filters'] },
  ];
  return (
    <div aria-hidden className="mx-auto mt-14 max-w-4xl rounded-2xl border border-line bg-surface p-3 shadow-pop">
      <div className="mb-3 flex items-center gap-1.5 px-1"><span className="size-2.5 rounded-full bg-line" /><span className="size-2.5 rounded-full bg-line" /><span className="size-2.5 rounded-full bg-line" /></div>
      <div className="grid gap-3 sm:grid-cols-3">
        {cols.map((col) => (
          <div key={col.t} className="rounded-xl bg-surface-2 p-3 text-left">
            <p className="mb-2 text-xs font-medium text-muted">{col.t}</p>
            <div className="space-y-2">
              {col.c.map((c) => <div key={c} className="rounded-lg border border-line bg-surface px-3 py-2.5 text-left text-[13px]">{c}</div>)}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Landing() {
  const { isAuthenticated } = useAuth();
  return (
    <>
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 text-center sm:px-6 sm:pt-24">
        <p className="mx-auto mb-5 w-fit rounded-full border border-line bg-surface px-3 py-1 text-xs text-muted">Multi-tenant SaaS starter · MERN stack</p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">Run your teams, plans and usage from one place</h1>
        <p className="mx-auto mt-5 max-w-xl text-base text-muted sm:text-lg">
          TeamFlow gives every organisation workspaces, role-based access, subscription billing and a live usage dashboard, ready to build on.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to={isAuthenticated ? '/app' : '/register'}><Button size="lg">{isAuthenticated ? 'Open your app' : 'Create free account'}<ArrowRight className="size-4" /></Button></Link>
          <Link to="/pricing"><Button size="lg" variant="secondary">See pricing</Button></Link>
        </div>
        <Illustration />
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 className="text-2xl font-semibold tracking-tight">Everything a SaaS team needs on day one</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <Card key={f.title} className="p-5">
                <f.icon className="size-5 text-accent" aria-hidden />
                <h3 className="mt-3 text-sm font-semibold">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted">{f.text}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <h2 className="text-2xl font-semibold tracking-tight">Simple pricing</h2>
        <p className="mt-2 text-sm text-muted">Start free. Upgrade when your team grows.</p>
        <div className="mt-8"><PricingCards /></div>
      </section>
    </>
  );
}
