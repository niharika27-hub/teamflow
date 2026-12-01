export const ok = (res, data = {}, message = 'Operation completed successfully', status = 200) =>
  res.status(status).json({ success: true, message, data });

export const created = (res, data = {}, message = 'Created successfully') => ok(res, data, message, 201);

export const paginated = (res, items, { page, limit, total }, message = 'Operation completed successfully') =>
  res.status(200).json({
    success: true,
    message,
    data: { items, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } },
  });
