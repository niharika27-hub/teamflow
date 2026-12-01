import { useCallback, useState } from 'react';

/** Page / page-size state for server-side paginated lists. Changing filters should call reset(). */
export function usePagination(initialLimit = 10) {
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(initialLimit);
  const reset = useCallback(() => setPage(1), []);
  const changeLimit = useCallback((n) => { setLimit(n); setPage(1); }, []);
  return { page, limit, setPage, setLimit: changeLimit, reset };
}
