import { STATUS_LABELS } from '../../utils/format.js';

// Lightweight SVG charts (no chart library needed). Colours come from CSS variables so they follow the theme.
const STATUS_COLORS = { todo: 'var(--muted)', in_progress: 'var(--info)', in_review: 'var(--warn)', completed: 'var(--ok)' };

/** Donut chart of tasks by status, with a legend that doubles as the accessible text alternative. */
export function TaskStatusChart({ data }) {
  const total = data.reduce((n, d) => n + d.count, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  const completed = data.find((d) => d.status === 'completed')?.count || 0;
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <svg viewBox="0 0 140 140" className="size-36 shrink-0 -rotate-90" role="img" aria-label={`Task completion: ${completed} of ${total} tasks completed`}>
        <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="16" />
        {total > 0 && data.map((d) => {
          const len = (d.count / total) * C;
          const el = d.count > 0 && (
            <circle key={d.status} cx="70" cy="70" r={R} fill="none" stroke={STATUS_COLORS[d.status]} strokeWidth="16"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />
          );
          offset += len;
          return el;
        })}
        <g className="rotate-90" style={{ transformOrigin: '70px 70px' }}>
          <text x="70" y="68" textAnchor="middle" className="fill-fg text-[22px] font-semibold">{total ? `${Math.round((completed / total) * 100)}%` : '–'}</text>
          <text x="70" y="86" textAnchor="middle" className="fill-muted text-[10px]">completed</text>
        </g>
      </svg>
      <ul className="w-full space-y-2 text-sm">
        {data.map((d) => (
          <li key={d.status} className="flex items-center justify-between gap-6">
            <span className="flex items-center gap-2"><span className="size-2.5 rounded-sm" style={{ background: STATUS_COLORS[d.status] }} aria-hidden />{STATUS_LABELS[d.status]}</span>
            <span className="tabular-nums text-muted">{d.count}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Grouped bars for the last 7 days: tasks created vs completed. */
export function WeeklyActivityChart({ data }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.created, d.completed]));
  const H = 120;
  const bw = 14;
  const gap = 8;
  const group = bw * 2 + gap;
  const step = 100 / data.length;
  return (
    <div>
      <svg viewBox="0 0 700 160" className="h-44 w-full" role="img" aria-label="Tasks created and completed per day over the last 7 days">
        {[0, 0.5, 1].map((t) => (
          <line key={t} x1="0" x2="700" y1={H - t * H + 10} y2={H - t * H + 10} stroke="var(--line)" strokeDasharray={t ? '3 4' : undefined} />
        ))}
        {data.map((d, i) => {
          const cx = (step * i + step / 2) * 7;
          const h1 = (d.created / max) * H;
          const h2 = (d.completed / max) * H;
          return (
            <g key={d.day}>
              <rect x={cx - group / 2} y={H + 10 - h1} width={bw} height={h1} rx="3" fill="var(--accent)"><title>{`${d.day}: ${d.created} created`}</title></rect>
              <rect x={cx - group / 2 + bw + gap} y={H + 10 - h2} width={bw} height={h2} rx="3" fill="var(--ok)"><title>{`${d.day}: ${d.completed} completed`}</title></rect>
              <text x={cx} y="150" textAnchor="middle" className="fill-muted text-[11px]">{new Date(`${d.day}T00:00:00`).toLocaleDateString('en-IN', { weekday: 'short' })}</text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-accent" aria-hidden />Created</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-ok" aria-hidden />Completed</span>
      </div>
    </div>
  );
}

/** Simple vertical bars for monthly consumption (e.g. API requests per month). */
export function UsageBarChart({ data, limit, label = 'Monthly usage' }) {
  if (!data.length) return null;
  const max = Math.max(1, limit || 0, ...data.map((d) => d.total));
  const H = 110;
  const step = 700 / data.length;
  return (
    <svg viewBox="0 0 700 150" className="h-40 w-full" role="img" aria-label={label}>
      {limit ? <line x1="0" x2="700" y1={H - (limit / max) * H + 10} y2={H - (limit / max) * H + 10} stroke="var(--warn)" strokeDasharray="5 4" /> : null}
      <line x1="0" x2="700" y1={H + 10} y2={H + 10} stroke="var(--line)" />
      {data.map((d, i) => {
        const h = (d.total / max) * H;
        const cx = step * i + step / 2;
        return (
          <g key={d.month}>
            <rect x={cx - 22} y={H + 10 - h} width="44" height={h} rx="4" fill="var(--accent)"><title>{`${d.month}: ${d.total.toLocaleString('en-IN')}`}</title></rect>
            <text x={cx} y={H - h + 2} textAnchor="middle" className="fill-fg text-[11px] font-medium">{d.total.toLocaleString('en-IN')}</text>
            <text x={cx} y="140" textAnchor="middle" className="fill-muted text-[11px]">{d.month}</text>
          </g>
        );
      })}
    </svg>
  );
}
