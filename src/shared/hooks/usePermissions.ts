import { useMemo } from 'react';
import { Permission } from '../../core/domain/types';
import {
  getAccessibleSiteIds,
  getRoleName,
  hasAnyPermission,
  hasPermission,
  hasSiteAccess,
} from '../../core/permissions/permissions';
import { useAppStore } from '../../core/state/useAppStore';

export function usePermissions() {
  const users = useAppStore((s) => s.domain.users);
  const roles = useAppStore((s) => s.domain.roles);
  const sites = useAppStore((s) => s.domain.sites);
  const activeUserId = useAppStore((s) => s.activeUserId);
  const language = useAppStore((s) => s.language);

  const activeUser = useMemo(
    () => users.find((u) => u.id === activeUserId) || null,
    [users, activeUserId]
  );

  const activeRoleName = useMemo(
    () => (activeUser ? getRoleName(activeUser.roleId, roles, language) : ''),
    [activeUser, roles, language]
  );

  const accessibleSites = useMemo(() => {
    const allowedIds = getAccessibleSiteIds(
      activeUser,
      sites.map((s) => s.id)
    );
    return sites.filter((s) => allowedIds.includes(s.id));
  }, [activeUser, sites]);

  return {
    activeUser,
    activeRoleName,
    accessibleSites,
    can: (permission: Permission) => hasPermission(activeUser, roles, permission),
    canAny: (permissions: Permission[]) => hasAnyPermission(activeUser, roles, permissions),
    canAccessSite: (siteId: string) => hasSiteAccess(activeUser, siteId),
  };
}
