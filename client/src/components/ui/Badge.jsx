import { cn } from './Button.jsx';

const tones = {
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
  success: 'bg-ok-soft text-ok',
  warning: 'bg-warn-soft text-warn',
  danger: 'bg-bad-soft text-bad',
  info: 'bg-info-soft text-info',
};

export function Badge({ tone = 'neutral', children, dot, className }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium', tones[tone], className)}>
      {dot && <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {children}
    </span>
  );
}

export const roleTone = { owner: 'accent', admin: 'info', member: 'neutral' };
export const priorityTone = { low: 'neutral', medium: 'info', high: 'warning', urgent: 'danger' };
export const statusTone = { todo: 'neutral', in_progress: 'info', in_review: 'warning', completed: 'success', active: 'success', trialing: 'info', past_due: 'danger', canceled: 'neutral', none: 'neutral', pending: 'warning', accepted: 'success', expired: 'neutral', revoked: 'neutral', rejected: 'neutral', paid: 'success', failed: 'danger', archived: 'neutral' };
