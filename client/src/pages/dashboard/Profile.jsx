import { useState } from 'react';
import { Upload } from 'lucide-react';
import { Button } from '../../components/ui/Button.jsx';
import { Card, CardHeader, PageHeader } from '../../components/ui/Card.jsx';
import { Input } from '../../components/ui/Input.jsx';
import { Avatar } from '../../components/ui/Avatar.jsx';
import { useAuth } from '../../hooks/useAuth.js';
import { useNotifications } from '../../hooks/useNotifications.js';
import { authApi } from '../../services/endpoints.js';
import { fieldErrors } from '../../utils/validators.js';

export default function Profile() {
  const { user, updateUser } = useAuth();
  const { toast, notifyError } = useNotifications();
  const [fullName, setFullName] = useState(user.fullName);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    if (fullName.trim().length < 2) return setError('Full name must be at least 2 characters');
    setError(null);
    setBusy(true);
    try { const d = await authApi.updateProfile({ fullName: fullName.trim() }); updateUser(d.user); toast.success('Profile updated'); } catch (err) { setError(fieldErrors(err).fullName || err.message); } finally { setBusy(false); }
    return undefined;
  }

  async function uploadPhoto(e) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoBusy(true);
    try { const d = await authApi.uploadAvatar(file); updateUser(d.user); toast.success('Profile picture updated'); } catch (err) { notifyError(err); } finally { setPhotoBusy(false); }
  }

  return (
    <>
      <PageHeader title="Profile" description="Your personal details." />
      <Card className="max-w-2xl">
        <CardHeader title="Personal information" />
        <form onSubmit={save} noValidate className="space-y-5 p-5">
          <div className="flex items-center gap-4">
            <Avatar name={user.fullName} src={user.avatar} size="lg" />
            <div>
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-line bg-surface px-3.5 text-sm font-medium hover:bg-surface-2 has-[:disabled]:opacity-50">
                <Upload className="size-4" aria-hidden />{photoBusy ? 'Uploading…' : 'Change photo'}
                <input type="file" className="sr-only" accept="image/png,image/jpeg,image/webp" onChange={uploadPhoto} disabled={photoBusy} aria-label="Upload profile picture" />
              </label>
              <p className="mt-1.5 text-xs text-muted">PNG, JPG or WebP, up to 2 MB.</p>
            </div>
          </div>
          <Input label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} error={error} />
          <Input label="Email" value={user.email} disabled hint={user.isEmailVerified ? 'Verified' : 'Not verified'} readOnly />
          <div className="flex justify-end"><Button type="submit" loading={busy} disabled={fullName.trim() === user.fullName}>Save changes</Button></div>
        </form>
      </Card>
    </>
  );
}
