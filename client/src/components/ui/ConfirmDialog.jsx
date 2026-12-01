import { useState } from 'react';
import { Modal } from './Modal.jsx';
import { Button } from './Button.jsx';

/** Confirmation dialog for destructive actions. onConfirm may be async; the button shows a spinner meanwhile. */
export function ConfirmDialog({ open, title, message, confirmLabel = 'Confirm', danger = true, onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const confirm = async () => {
    setBusy(true);
    try {
      await onConfirm();
      onClose();
    } catch {
      /* the caller already showed the error; keep the dialog open so the user can retry or cancel */
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open={open}
      onClose={busy ? undefined : onClose}
      title={title}
      size="sm"
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={confirm} loading={busy}>{confirmLabel}</Button>
        </>
      )}
    >
      <p className="text-sm text-muted">{message}</p>
    </Modal>
  );
}
