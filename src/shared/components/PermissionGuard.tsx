import React from 'react';
import { ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Permission } from '../../core/domain/types';
import { usePermissions } from '../hooks/usePermissions';
import { Button, Card } from './UI';

export function PermissionGuard({
  permission,
  anyOf,
  children,
  fallback = null,
  asPage = false,
}: {
  permission?: Permission;
  anyOf?: Permission[];
  children: React.ReactNode;
  fallback?: React.ReactNode;
  asPage?: boolean;
}) {
  const { can, canAny, activeRoleName } = usePermissions();
  const navigate = useNavigate();

  const allowed = permission
    ? can(permission)
    : anyOf
    ? canAny(anyOf)
    : true;

  if (allowed) return <>{children}</>;
  if (!asPage) return <>{fallback}</>;

  return (
    <Card className="max-w-lg mx-auto my-12 text-center p-8">
      <div className="w-12 h-12 rounded-2xl bg-red-50 dark:bg-red-950/50 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto mb-4">
        <ShieldAlert className="w-6 h-6" />
      </div>
      <h2 className="text-lg font-bold text-slate-900 dark:text-white">Accès non autorisé</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400 mt-2">
        Votre rôle simulé actuel (<strong className="text-slate-700 dark:text-slate-200">{activeRoleName}</strong>) ne
        dispose pas de la permission requise pour consulter ou modifier ce module.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Button variant="outline" onClick={() => navigate('/app/dashboard')}>
          Retour au tableau de bord
        </Button>
      </div>
    </Card>
  );
}
