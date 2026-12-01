import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useNotifications } from '../../hooks/useNotifications.js';
import { cn } from './Button.jsx';

const icons = { success: CheckCircle2, error: XCircle, info: Info };
const tones = { success: 'text-ok', error: 'text-bad', info: 'text-info' };

/** Renders success/error toasts. Errors use role="alert" so screen readers announce them. */
export function Toaster() {
  const { toasts, dismiss } = useNotifications();
  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const Icon = icons[t.type];
        return (
          <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'} className="animate-in pointer-events-auto flex items-start gap-3 rounded-xl border border-line bg-surface p-3.5 shadow-pop">
            <Icon className={cn('mt-0.5 size-4 shrink-0', tones[t.type])} aria-hidden />
            <p className="flex-1 text-sm">{t.message}</p>
            <button onClick={() => dismiss(t.id)} aria-label="Dismiss" className="text-muted hover:text-fg"><X className="size-4" /></button>
          </div>
        );
      })}
    </div>
  );
}
