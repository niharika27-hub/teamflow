import { Link } from 'react-router-dom';
import { Bell, BarChart3, CreditCard, FileClock, FolderKanban, KeyRound, Paperclip, ToggleRight, Users } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card } from '../../components/ui/Card.jsx';

const groups = [
  { icon: KeyRound, title: 'Authentication', items: ['Email verification and password reset', 'Password or email one-time-code sign-in', 'Short-lived access tokens with rotating refresh sessions', 'Session list with remote sign-out'] },
  { icon: Users, title: 'Organisations & teams', items: ['Multiple organisations per user', 'Expiring email invitations', 'Owner, admin and member roles', 'Ownership transfer'] },
  { icon: FolderKanban, title: 'Workspaces & tasks', items: ['List and Kanban board views', 'Drag a card to change its status', 'Priorities, due dates and assignees', 'Search and filters'] },
  { icon: Paperclip, title: 'Files', items: ['Profile pictures and organisation logos', 'Task attachments with type and size checks', 'Private downloads for organisation members only'] },
  { icon: CreditCard, title: 'Billing', items: ['Free, Pro and Business plans', 'Stripe Checkout and customer portal', 'Signed, idempotent webhooks', 'Invoices and billing history'] },
  { icon: BarChart3, title: 'Usage & limits', items: ['Members, workspaces, tasks, storage and API calls metered', 'Limits enforced on the server', 'Upgrade prompts when a limit is reached'] },
  { icon: FileClock, title: 'Audit logs', items: ['Who did what, and when', 'Filter by action, user and date range', 'Secrets are never logged'] },
  { icon: ToggleRight, title: 'Feature flags', items: ['Turn features on or off without redeploying', 'Per-plan access and percentage rollout', 'Enforced in both API and UI'] },
  { icon: Bell, title: 'Notifications', items: ['Invitations, assignments, role and plan changes', 'Unread counter and mark-as-read'] },
];

export default function Features() {
  return (
    <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Features</h1>
      <p className="mt-2 max-w-xl text-muted">The building blocks every subscription product ends up needing, already wired together.</p>
      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((g) => (
          <Card key={g.title} className="p-6">
            <g.icon className="size-5 text-accent" aria-hidden />
            <h2 className="mt-3 text-sm font-semibold">{g.title}</h2>
            <ul className="mt-3 space-y-1.5 text-sm text-muted">{g.items.map((i) => <li key={i}>• {i}</li>)}</ul>
          </Card>
        ))}
      </div>
      <div className="mt-12 text-center"><Link to="/register"><Button size="lg">Create free account</Button></Link></div>
    </section>
  );
}
