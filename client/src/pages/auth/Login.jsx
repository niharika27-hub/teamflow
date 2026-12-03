import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { authApi } from '../../services/endpoints.js';
import { EMAIL_RE, fieldErrors, validateLogin } from '../../utils/validators.js';

export default function Login() {
  const { login, loginWithOtp } = useAuth();
  const { toast } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: location.state?.email || '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [needsVerify, setNeedsVerify] = useState(false);
  const [loginMethod, setLoginMethod] = useState(location.state?.loginWithOtp ? 'otp' : 'password');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [devCode, setDevCode] = useState(null);
  const [devVerificationLink, setDevVerificationLink] = useState(null);
  const [outboxError, setOutboxError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const next = location.state?.from || '/app';
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setFormError(null);
    setNeedsVerify(false);
    const errs = validateLogin(values);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      await login({ email: values.email.trim(), password: values.password });
      navigate(next, { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(err.message);
      setNeedsVerify(err.code === 'EMAIL_NOT_VERIFIED');
    } finally {
      setBusy(false);
    }
  }

  async function requestOtp(e) {
    e?.preventDefault();
    setFormError(null);
    setNotice(null);
    setDevCode(null);
    setDevVerificationLink(null);
    setOutboxError(null);
    const email = values.email.trim().toLowerCase();
    if (!EMAIL_RE.test(email)) {
      setErrors({ email: 'Enter a valid email address' });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await authApi.requestLoginOtp(email);
      setValues((v) => ({ ...v, email }));
      setOtpSent(true);
      setOtpCode('');
      setNotice('If an active, verified account exists for this email, a sign-in code has been sent. The code expires in 10 minutes.');
      if (import.meta.env.DEV) {
        try {
          const { emails } = await authApi.devOutbox(email);
          const message = [...emails].reverse().find((item) => item.subject === 'Your TeamFlow sign-in code');
          const verification = [...emails].reverse().find((item) => item.subject === 'Verify your TeamFlow email');
          setDevCode(message?.text?.match(/\b\d{6}\b/)?.[0] || null);
          setDevVerificationLink(verification?.link || null);
          if (!message) setOutboxError('No local sign-in code was found. Verify your email before requesting a code, or check your SMTP settings.');
        } catch (err) {
          setOutboxError(err.message);
        }
      }
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resendVerificationForOtp() {
    setBusy(true);
    setOutboxError(null);
    try {
      const email = values.email.trim().toLowerCase();
      await authApi.resendVerification(email);
      const { emails } = await authApi.devOutbox(email);
      const verification = [...emails].reverse().find((item) => item.subject === 'Verify your TeamFlow email');
      setDevVerificationLink(verification?.link || null);
      if (!verification?.link) setOutboxError('No verification link was found. Check the email address and SMTP settings.');
    } catch (err) {
      setOutboxError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function onOtpSubmit(e) {
    e.preventDefault();
    setFormError(null);
    if (!/^\d{6}$/.test(otpCode)) {
      setFormError('Enter the 6-digit sign-in code');
      return;
    }
    setBusy(true);
    try {
      await loginWithOtp({ email: values.email.trim().toLowerCase(), code: otpCode });
      navigate(next, { replace: true });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    try { await authApi.resendVerification(values.email.trim()); toast.success('If the account is unverified, a new email has been sent.'); } catch (err) { toast.error(err.message); }
  }

  return (
    <AuthLayout
      title={loginMethod === 'otp' ? 'Log in with an email code' : 'Welcome back'}
      subtitle={loginMethod === 'otp' ? 'We will email a one-time sign-in code to your account.' : 'Log in to your TeamFlow account.'}
      footer={<>No account? <Link to="/register" className="font-medium text-accent hover:underline">Create one</Link></>}
    >
      {loginMethod === 'otp' ? (
        <form onSubmit={otpSent ? onOtpSubmit : requestOtp} noValidate className="space-y-4">
          {formError && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{formError}</p>}
          {notice && <p role="status" className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{notice}</p>}
          <Input
            label="Email"
            type="email"
            autoComplete="email"
            value={values.email}
            onChange={(e) => {
              setValues((v) => ({ ...v, email: e.target.value }));
              setErrors({});
              if (otpSent) { setOtpSent(false); setOtpCode(''); setNotice(null); setDevCode(null); }
            }}
            error={errors.email}
          />
          {otpSent && (
            <>
              <Input label="6-digit sign-in code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))} autoFocus />
              {import.meta.env.DEV && devCode && <p role="status" className="text-sm text-muted">Development sign-in code: <strong>{devCode}</strong></p>}
              {import.meta.env.DEV && outboxError && <p role="status" className="text-sm text-muted">{outboxError}</p>}
              {import.meta.env.DEV && devVerificationLink && <a href={devVerificationLink} className="block text-sm font-medium text-accent underline">Open development verification link</a>}
              {import.meta.env.DEV && !devCode && <Button type="button" variant="ghost" className="w-full" loading={busy} onClick={resendVerificationForOtp}>Resend verification email</Button>}
              <Button type="button" variant="ghost" className="w-full" loading={busy} onClick={requestOtp}>Send a new code</Button>
            </>
          )}
          <Button type="submit" className="w-full" loading={busy} disabled={otpSent && otpCode.length !== 6}>
            {otpSent ? 'Verify code and log in' : 'Send sign-in code'}
          </Button>
          <button type="button" onClick={() => { setLoginMethod('password'); setFormError(null); }} className="w-full text-center text-sm text-muted hover:text-fg">
            Use password instead
          </button>
        </form>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">
              {formError}
              {needsVerify && <button type="button" onClick={resend} className="ml-1 font-medium underline">Resend verification email</button>}
            </div>
          )}
          <Input label="Email" type="email" autoComplete="email" value={values.email} onChange={set('email')} error={errors.email} />
          <Input label="Password" type="password" autoComplete="current-password" value={values.password} onChange={set('password')} error={errors.password} />
          <div className="flex items-center justify-between text-sm">
            <Link to="/forgot-password" state={{ email: values.email.trim() }} className="text-muted hover:text-fg">Forgot password?</Link>
            <button type="button" onClick={() => { setLoginMethod('otp'); setFormError(null); }} className="font-medium text-accent hover:underline">Use email code</button>
          </div>
          <Button type="submit" className="w-full" loading={busy}>Log in</Button>
        </form>
      )}
    </AuthLayout>
  );
}
