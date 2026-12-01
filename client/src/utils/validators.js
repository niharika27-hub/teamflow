// Client-side validation mirrors the server's express-validator rules so users get instant feedback.
// The server still validates everything again; these checks are only for UX.
export const EMAIL_RE = /^\S+@\S+\.\S+$/;

export function validatePassword(pw = '') {
  if (pw.length < 8) return 'Password must be at least 8 characters';
  if (pw.length > 72) return 'Password must be at most 72 characters';
  if (!/[a-z]/.test(pw)) return 'Password needs a lowercase letter';
  if (!/[A-Z]/.test(pw)) return 'Password needs an uppercase letter';
  if (!/\d/.test(pw)) return 'Password needs a number';
  return null;
}

export function validateRegister({ fullName = '', email = '', password = '', confirmPassword = '' }) {
  const e = {};
  if (fullName.trim().length < 2) e.fullName = 'Full name must be at least 2 characters';
  if (!EMAIL_RE.test(email.trim())) e.email = 'Enter a valid email address';
  const pw = validatePassword(password);
  if (pw) e.password = pw;
  if (confirmPassword !== password) e.confirmPassword = 'Passwords do not match';
  return e;
}

export function validateLogin({ email = '', password = '' }) {
  const e = {};
  if (!EMAIL_RE.test(email.trim())) e.email = 'Enter a valid email address';
  if (!password) e.password = 'Password is required';
  return e;
}

export function validateReset({ password = '', confirmPassword = '' }) {
  const e = {};
  const pw = validatePassword(password);
  if (pw) e.password = pw;
  if (confirmPassword !== password) e.confirmPassword = 'Passwords do not match';
  return e;
}

/** Convert the API's [{ field, message }] list into { field: message } for form display. */
export const fieldErrors = (apiError) =>
  Object.fromEntries((apiError?.errors || []).filter((x) => x.field).map((x) => [x.field, x.message]));
