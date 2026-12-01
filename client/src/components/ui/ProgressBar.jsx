import { cn } from './Button.jsx';

/** Usage progress bar: turns amber at 80% and red at 100% so limits are noticed early. */
export function ProgressBar({ label, used, limit, unit = '' }) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const tone = percent >= 100 ? 'bg-bad' : percent >= 80 ? 'bg-warn' : 'bg-accent';
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="tabular-nums text-muted">{used.toLocaleString('en-IN')}{unit} / {limit.toLocaleString('en-IN')}{unit}</span>
      </div>
      <div role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-surface-2">
        <div className={cn('h-full rounded-full transition-all duration-500', tone)} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
