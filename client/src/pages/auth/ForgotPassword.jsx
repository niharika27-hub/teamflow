import { useState } from 'react';
import { Link } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { authApi } from '../../services/endpoints.js';
import { EMAIL_RE } from '../../utils/validators.js';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!EMAIL_RE.test(email.trim())) return setError('Enter a valid email address');
    setError(null);
    setBusy(true);
    try { await authApi.forgot(email.trim()); setSent(true); } catch (err) { setError(err.message); } finally { setBusy(false); }
    return undefined;
  }

  return (
    <AuthLayout title="Forgot your password?" subtitle="We will email you a link to reset it." footer={<><Link to="/login" className="font-medium text-accent hover:underline">Back to login</Link><span className="mx-2 text-muted">·</span><Link to="/login" state={{ loginWithOtp: true, email: email.trim() }} className="font-medium text-accent hover:underline">Sign in with an email code</Link></>}>
      {sent ? (
        <p role="status" className="text-sm">If an account exists for <strong>{email}</strong>, a reset link is on its way. It expires in 1 hour.</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <Input label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={error} />
          <Button type="submit" className="w-full" loading={busy}>Send reset link</Button>
        </form>
      )}
    </AuthLayout>
  );
}
