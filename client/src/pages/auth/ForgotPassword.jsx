import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { authApi } from '../../services/endpoints.js';
import { EMAIL_RE } from '../../utils/validators.js';

export default function ForgotPassword() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [resetLink, setResetLink] = useState(null);
  const [outboxError, setOutboxError] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(cleanEmail)) return setError('Enter a valid email address');
    setError(null);
    setResetLink(null);
    setOutboxError(null);
    setBusy(true);
    try {
      await authApi.forgot(cleanEmail);
      setEmail(cleanEmail);
      setSent(true);
      if (import.meta.env.DEV) {
        try {
          const { emails } = await authApi.devOutbox(cleanEmail);
          const resetEmail = [...emails].reverse().find((item) => item.subject === 'Reset your TeamFlow password');
          setResetLink(resetEmail?.link || null);
        } catch (err) {
          setOutboxError(err.message);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="We will email you a link to reset it." footer={<><Link to="/login" className="font-medium text-accent hover:underline">Back to login</Link><span className="mx-2 text-muted">·</span><Link to="/login" state={{ loginWithOtp: true, email: email.trim() }} className="font-medium text-accent hover:underline">Sign in with an email code</Link></>}>
      {sent ? (
        <div className="space-y-3">
          <p role="status" className="text-sm">If an account exists for <strong>{email}</strong>, a reset link is on its way. It expires in 1 hour.</p>
          {import.meta.env.DEV && resetLink && (
            <a href={resetLink} className="block text-sm font-medium text-accent underline">Open development reset link</a>
          )}
          {import.meta.env.DEV && outboxError && (
            <p role="status" className="text-xs text-muted">Could not load the development email: {outboxError}</p>
          )}
        </div>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  );
}
