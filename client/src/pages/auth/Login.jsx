import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { authApi } from '../../services/endpoints.js';
import { EMAIL_RE, fieldErrors, validateLogin } from '../../utils/validators.js';

export default function Login() {
  const { login, loginWithOtp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [values, setValues] = useState({ email: location.state?.email || '', password: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [loginMethod, setLoginMethod] = useState(location.state?.loginWithOtp ? 'otp' : 'password');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const next = location.state?.from || '/app';
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setFormError(null);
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
    } finally {
      setBusy(false);
    }
  }

  async function requestOtp(e) {
    e?.preventDefault();
    setFormError(null);
    setNotice(null);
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
      setNotice('If an active account exists for this email, a sign-in code has been sent. The code expires in 10 minutes.');
    } catch (err) {
      setFormError(err.message);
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
              if (otpSent) { setOtpSent(false); setOtpCode(''); setNotice(null); }
            }}
            error={errors.email}
          />
          {otpSent && (
            <>
              <Input label="6-digit sign-in code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))} autoFocus />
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
          {formError && <div role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{formError}</div>}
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
