// Wraps async controllers so rejected promises reach the global error handler.
export const catchAsync = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
