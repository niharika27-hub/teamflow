import { RowsSkeleton } from './Skeleton.jsx';
import { EmptyState, ErrorState } from './States.jsx';
import { cn } from './Button.jsx';

/**
 * Responsive data table.
 * columns: [{ key, header, render?(row), className?, align? }]
 * On small screens each row becomes a stacked card so nothing needs sideways scrolling.
 * Handles the loading / error / empty states itself.
 */
export function DataTable({ columns, rows, rowKey = (r) => r._id || r.id, loading, error, onRetry, empty, onRowClick, caption }) {
  if (loading && !rows?.length) return <RowsSkeleton />;
  if (error && !rows?.length) return <ErrorState error={error} onRetry={onRetry} />;
  if (!rows?.length) return <EmptyState {...empty} title={empty?.title || 'Nothing here yet'} />;

  const cell = (col, row) => (col.render ? col.render(row) : row[col.key]);
  return (
    <div className={cn(loading && 'opacity-60 transition-opacity')} aria-busy={loading}>
      <table className="hidden w-full text-sm md:table">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line text-left text-xs font-medium uppercase tracking-wide text-muted">
            {columns.map((c) => (
              <th key={c.key} scope="col" className={cn('px-4 py-2.5 font-medium', c.align === 'right' && 'text-right', c.className)}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={cn('border-b border-line last:border-0 transition-colors', onRowClick && 'cursor-pointer hover:bg-surface-2')}
            >
              {columns.map((c) => (
                <td key={c.key} className={cn('px-4 py-3 align-middle', c.align === 'right' && 'text-right', c.className)}>{cell(c, row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="divide-y divide-line md:hidden">
        {rows.map((row) => (
          <li key={rowKey(row)} className="space-y-1.5 p-4" onClick={onRowClick ? () => onRowClick(row) : undefined}>
            {columns.map((c) => (
              <div key={c.key} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-muted">{c.header}</span>
                <span className="min-w-0 text-right">{cell(c, row)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
