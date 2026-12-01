import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from './Button.jsx';

/** Server-side pagination controls. `pagination` is the object returned by the API. */
export function Pagination({ pagination, onPage, disabled }) {
  if (!pagination || pagination.total === 0) return null;
  const { page, limit, total, totalPages } = pagination;
  const from = (page - 1) * limit + 1;
  const to = Math.min(total, page * limit);
  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm">
      <p className="text-muted">
        <span className="hidden sm:inline">Showing </span>{from}–{to} of {total}
      </p>
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted">Page {page} of {totalPages}</span>
        <Button variant="secondary" size="sm" icon={ChevronLeft} aria-label="Previous page" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)} />
        <Button variant="secondary" size="sm" icon={ChevronRight} aria-label="Next page" disabled={disabled || page >= totalPages} onClick={() => onPage(page + 1)} />
      </div>
    </nav>
  );
}
