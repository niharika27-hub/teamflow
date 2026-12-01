// Prevents NoSQL operator injection ({"email": {"$ne": null}}) by removing keys that start with "$"
// or contain "." from body, params and query. (Express 5 makes req.query read-only, so we mutate in place.)
function clean(obj) {
  if (!obj || typeof obj !== 'object') return;
  for (const key of Object.keys(obj)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete obj[key];
    } else {
      clean(obj[key]);
    }
  }
}

export const sanitizeInput = (req, _res, next) => {
  clean(req.body);
  clean(req.params);
  clean(req.query);
  next();
};
