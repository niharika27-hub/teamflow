import { Notification } from '../models/index.js';
import { catchAsync } from '../utils/catchAsync.js';
import { ok } from '../utils/response.js';
import { AppError } from '../utils/AppError.js';

export const list = catchAsync(async (req, res) => {
  const limit = Math.min(50, parseInt(req.query.limit, 10) || 20);
  const [items, unreadCount] = await Promise.all([
    Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ userId: req.user._id, isRead: false }),
  ]);
  ok(res, { notifications: items, unreadCount });
});

export const markRead = catchAsync(async (req, res) => {
  // userId in the filter ensures users can only touch their own notifications.
  const n = await Notification.findOneAndUpdate({ _id: req.params.id, userId: req.user._id }, { isRead: true }, { returnDocument: 'after' });
  if (!n) throw AppError.notFound('Notification not found');
  ok(res, { notification: n });
});

export const markAllRead = catchAsync(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
  ok(res, {}, 'All notifications marked as read');
});
