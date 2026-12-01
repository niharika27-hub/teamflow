import { useMemo } from 'react';
import { useOrganisation } from './useOrganisation.js';
import { useAuth } from './useAuth.js';

/**
 * UX-only permission helpers. The backend is the authority: these just hide controls the
 * user could not use anyway.
 */
export function usePermissions() {
  const { role, features } = useOrganisation();
  const { user } = useAuth();
  return useMemo(() => {
    const isOwner = role === 'owner';
    const isAdmin = role === 'admin';
    const manager = isOwner || isAdmin;
    return {
      role,
      isOwner,
      isAdmin,
      isSuperAdmin: user?.globalRole === 'superadmin',
      canManageTeam: manager,
      canManageWorkspaces: manager,
      canEditOrg: manager,
      canViewUsage: manager,
      canManageBilling: isOwner,
      canChangeRoles: isOwner,
      canDeleteOrg: isOwner,
      canTransfer: isOwner,
      hasFeature: (key) => features.includes(key),
    };
  }, [role, features, user]);
}
