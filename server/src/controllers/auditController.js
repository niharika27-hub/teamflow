import mongoose from 'mongoose';
import { AuditLog } from '../models/index.js';
import { catchAsync } from '../utils/catchAsync.js';
import { paginated } from '../utils/response.js';
import { parseListQuery } from '../utils/pagination.js';
import { AppError } from '../utils/AppError.js';

/** Shared by the organisation and platform audit-log endpoints. Filters: action, actorId, from, to. */
export async function queryLogs(baseFilter, query) {
  const q = parseListQuery(query);
  const filter = { ...baseFilter };
  if (query.action) filter.action = String(query.action).slice(0, 60);
  if (query.actorId) {
    if (!mongoose.isValidObjectId(query.actorId)) throw AppError.badRequest('Invalid actorId', 'INVALID_ID');
    filter.actorId = query.actorId;
  }
  if (query.from || query.to) {
    filter.createdAt = {};
    if (query.from) {
      const d = new Date(query.from);
      if (Number.isNaN(d.getTime())) throw AppError.badRequest('Invalid from date', 'INVALID_QUERY');
      filter.createdAt.$gte = d;
    }
    if (query.to) {
      const d = new Date(query.to);
      if (Number.isNaN(d.getTime())) throw AppError.badRequest('Invalid to date', 'INVALID_QUERY');
      filter.createdAt.$lte = d;
    }
  }
  const [items, total] = await Promise.all([
    AuditLog.find(filter).sort({ createdAt: -1 }).skip(q.skip).limit(q.limit).populate('actorId', 'fullName email').populate('organisationId', 'name').lean(),
    AuditLog.countDocuments(filter),
  ]);
  return { items, total, page: q.page, limit: q.limit };
}

export const orgLogs = catchAsync(async (req, res) => {
  const { items, total, page, limit } = await queryLogs({ organisationId: req.org._id }, req.query);
  paginated(res, items, { page, limit, total });
});
