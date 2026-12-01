import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { authApi } from '../../services/endpoints.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { fieldErrors, validateReset } from '../../utils/validators.js';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const navigate = useNavigate();
  const { toast } = useNotifications();
  const [values, setValues] = useState({ password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    const errs = validateReset(values);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setFormError(null);
    try {
      await authApi.reset({ token, ...values });
      toast.success('Password updated. Please log in.');
      navigate('/login', { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return <AuthLayout title="Reset link missing"><p className="text-sm">This link is incomplete. <Link to="/forgot-password" className="text-accent underline">Request a new one.</Link></p></AuthLayout>;
  }
  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {formError && <p role="alert" className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{formError} <Link to="/forgot-password" className="underline">Request a new link</Link></p>}
        <Input label="New password" type="password" autoComplete="new-password" value={values.password} onChange={set('password')} error={errors.password} />
        <Input label="Confirm password" type="password" autoComplete="new-password" value={values.confirmPassword} onChange={set('confirmPassword')} error={errors.confirmPassword} />
        <Button type="submit" className="w-full" loading={busy}>Reset password</Button>
      </form>
    </AuthLayout>
  );
}
