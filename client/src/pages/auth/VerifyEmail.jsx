import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Loader2, XCircle } from 'lucide-react';
import { AuthLayout } from '../../components/layout/AuthLayout.jsx';
import { Button } from '../../components/ui/Button.jsx';
import { authApi } from '../../services/endpoints.js';

/** Opened from the link in the verification email: /verify-email?token=... */
export default function VerifyEmail() {
  const [params] = useSearchParams();
  const token = params.get('token');
  const [state, setState] = useState(token ? 'loading' : 'missing');
  const [message, setMessage] = useState('');
  const started = useRef(false); // tokens are single-use: never submit twice (React StrictMode runs effects twice)

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    authApi.verifyEmail(token)
      .then(() => setState('ok'))
      .catch((err) => { setMessage(err.message); setState('error'); });
  }, [token]);

  return (
    <AuthLayout title="Email verification">
      <div className="flex flex-col items-center py-4 text-center" role="status">
        {state === 'loading' && <><Loader2 className="size-9 animate-spin text-accent" aria-hidden /><p className="mt-4 text-sm">Verifying your email…</p></>}
        {state === 'ok' && <><CheckCircle2 className="size-10 text-ok" aria-hidden /><p className="mt-4 text-sm">Your email is verified. You can now log in.</p><Link to="/login" className="mt-5"><Button>Log in</Button></Link></>}
        {(state === 'error' || state === 'missing') && (
          <>
            <XCircle className="size-10 text-bad" aria-hidden />
            <p className="mt-4 text-sm">{state === 'missing' ? 'This verification link is incomplete.' : message}</p>
            <p className="mt-1 text-xs text-muted">Links expire after 24 hours and can only be used once. Log in to request a new one.</p>
            <Link to="/login" className="mt-5"><Button variant="secondary">Go to login</Button></Link>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
