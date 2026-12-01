// Parses and restricts page/limit/sort/order query params.
export function parseListQuery(query, allowedSort = ['createdAt'], defaultSort = 'createdAt') {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 10));
  const sortField = allowedSort.includes(query.sort) ? query.sort : defaultSort;
  const order = query.order === 'asc' ? 1 : -1;
  const search = typeof query.search === 'string' ? query.search.trim().slice(0, 100) : '';
  return { page, limit, skip: (page - 1) * limit, sort: { [sortField]: order }, search };
}

export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
