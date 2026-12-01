import { cn } from './Button.jsx';

export function Skeleton({ className }) {
  return <div className={cn('skeleton', className)} aria-hidden />;
}

/** Skeleton placeholder shaped like a stat card / a list of rows. */
export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-line bg-surface p-5" role="status" aria-label="Loading">
      <Skeleton className="h-3 w-24" />
      <Skeleton className="mt-4 h-7 w-16" />
      <Skeleton className="mt-3 h-3 w-32" />
    </div>
  );
}

export function RowsSkeleton({ rows = 5 }) {
  return (
    <div className="space-y-3 p-4" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-2"><Skeleton className="h-3 w-1/3" /><Skeleton className="h-3 w-1/2" /></div>
        </div>
      ))}
    </div>
  );
}
