import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MailCheck } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { authApi } from '../../services/endpoints.js';
import { fieldErrors, validateRegister } from '../../utils/validators.js';

export default function Register() {
  const [values, setValues] = useState({ fullName: '', email: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [verificationLink, setVerificationLink] = useState(null);
  const [outboxError, setOutboxError] = useState(null);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    setFormError(null);
    const errs = validateRegister(values);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const email = values.email.trim().toLowerCase();
      await authApi.register({ ...values, fullName: values.fullName.trim(), email });
      setDone(true);
      if (import.meta.env.DEV) {
        try {
          const { emails } = await authApi.devOutbox(email);
          const verificationEmail = [...emails].reverse().find((item) => item.subject === 'Verify your TeamFlow email');
          setVerificationLink(verificationEmail?.link || null);
        } catch (err) {
          setOutboxError(err.message);
        }
      }
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(err.code === 'EMAIL_TAKEN' ? 'An account with this email already exists. Try logging in.' : err.message);
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <AuthLayout title="Check your email">
        <div className="flex flex-col items-center py-4 text-center">
          <MailCheck className="size-10 text-accent" aria-hidden />
          <p className="mt-4 text-sm">A verification link was requested for <strong>{values.email}</strong>. Open it to activate your account, then log in.</p>
          {import.meta.env.DEV && (
            verificationLink ? (
              <a href={verificationLink} className="mt-4 font-medium text-accent underline">Open development verification link</a>
            ) : (
              <p role="status" className="mt-4 text-sm text-muted">
                {outboxError
                  ? `Could not load the development email: ${outboxError}`
                  : 'No verification email was found in the local outbox. Check your inbox or configure SMTP in server/.env.'}
              </p>
            )
          )}
          <Link to="/login" className="mt-5"><Button variant="secondary">Go to login</Button></Link>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Create your account" subtitle="Free forever for small teams." footer={<>Already registered? <Link to="/login" className="font-medium text-accent hover:underline">Log in</Link></>}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{formError}</p>}
        <Input label="Full name" autoComplete="name" value={values.fullName} onChange={set('fullName')} error={errors.fullName} />
        <Input label="Email" type="email" autoComplete="email" value={values.email} onChange={set('email')} error={errors.email} />
        <Input label="Password" type="password" autoComplete="new-password" value={values.password} onChange={set('password')} error={errors.password} hint="At least 8 characters with upper and lower case letters and a number." />
        <Input label="Confirm password" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} />
        <Button type="submit" className="w-full" loading={busy}>Create account</Button>
      </form>
    </AuthLayout>
  );
}
