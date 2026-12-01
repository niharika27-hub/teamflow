import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { Modal } from './Modal.jsx';
import { Button } from './Button.jsx';
import { useNotifications } from '../../hooks/useNotifications.js';
import { useOrganisation } from '../../hooks/useOrganisation.js';
import { usePermissions } from '../../hooks/usePermissions.js';

/** Shown whenever the API reports a plan limit (409/429) or an unavailable feature (403). */
export function UpgradeModal() {
  const { upgrade, clearUpgrade } = useNotifications();
  const { currentId } = useOrganisation();
  const { canManageBilling } = usePermissions();
  return (
    <Modal
      open={!!upgrade}
      onClose={clearUpgrade}
      title="Upgrade to continue"
      size="sm"
      footer={(
        <>
          <Button variant="secondary" onClick={clearUpgrade}>Not now</Button>
          {currentId && canManageBilling && (
            <Link to={`/app/${currentId}/plans`} onClick={clearUpgrade}>
              <Button icon={Sparkles}>View plans</Button>
            </Link>
          )}
        </>
      )}
    >
      <p className="text-sm">{upgrade?.message}</p>
      {!canManageBilling && <p className="mt-3 text-sm text-muted">Ask your organisation owner to upgrade the plan.</p>}
    </Modal>
  );
}
