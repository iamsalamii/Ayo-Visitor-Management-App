import { useMemo } from 'react';
import { CheckCircle2, MonitorSmartphone, UserCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  StatusLabel,
  getVisitStatusTone,
} from '../../shared/components/UI';

export function ReceptionQueuePage() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const decideApproval = useAppStore((s) => s.decideApproval);
  const performCheckIn = useAppStore((s) => s.performCheckIn);
  const pushToast = useAppStore((s) => s.pushToast);

  const queueVisits = useMemo(
    () =>
      domain.visits.filter(
        (v) =>
          (activeSiteId === 'all' || v.siteId === activeSiteId) &&
          (v.status === 'Pending Approval' || v.status === 'Approved' || v.status === 'Scheduled')
      ),
    [domain.visits, activeSiteId]
  );

  const handleApproveAndCheckIn = (visitId: string) => {
    const visit = domain.visits.find((v) => v.id === visitId);
    if (!visit) return;
    if (visit.status === 'Pending Approval') {
      const app = domain.approvals.find((a) => a.visitId === visitId && a.status === 'Pending');
      if (app) {
        decideApproval(app.id, 'Approved', 'Validé depuis la file d’attente réception.');
      }
    }
    const badge = domain.badges.find((b) => b.siteId === visit.siteId && b.status === 'Available');
    const res = performCheckIn({
      visitId,
      badgeId: badge?.id,
      overrideSiteMismatch: true,
      complianceAccepted: true,
      safetyAccepted: true,
    });
    if (res.ok) {
      pushToast({
        type: 'success',
        title: 'Visiteur accueilli et badge attribué',
        description: badge ? `Badge ${badge.badgeNumber} attribué.` : undefined,
      });
    } else {
      pushToast({ type: 'error', title: 'Action impossible', description: res.error });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="File d’attente Réception"
        subtitle="Centralise les arrivées autonomes de la borne Kiosk et les visiteurs attendus à traiter au comptoir."
        actions={
          <Button variant="outline" onClick={() => navigate('/app/reception/check-in')}>
            Poste Check-in complet
          </Button>
        }
      />

      {queueVisits.length === 0 ? (
        <EmptyState
          title="File d’attente vide"
          description="Aucune demande Kiosk ou visite en attente sur ce site."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {queueVisits.map((v) => {
            const vis = domain.visitors.find((x) => x.id === v.visitorId);
            const host = domain.employees.find((x) => x.id === v.hostEmployeeId);
            const site = domain.sites.find((s) => s.id === v.siteId);
            return (
              <Card key={v.id} className="flex flex-col justify-between space-y-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      {v.source === 'Kiosk' && (
                        <MonitorSmartphone className="w-4 h-4 text-indigo-600 shrink-0" />
                      )}
                      <h3 className="font-bold text-slate-900 dark:text-white">
                        {vis?.firstName} {vis?.lastName}
                      </h3>
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {vis?.organization} · {site?.code} · Hôte : {host?.firstName} {host?.lastName}
                    </p>
                    <p className="text-xs font-mono text-slate-400 mt-1">
                      {v.code} · {v.scheduledDate} {v.scheduledTime} · Source : {v.source}
                    </p>
                  </div>
                  <StatusLabel label={v.status} tone={getVisitStatusTone(v.status)} />
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/app/visits/${v.id}`)}
                  >
                    Détails
                  </Button>
                  {can('visits.checkin') && (
                    <Button
                      variant="primary"
                      size="sm"
                      icon={
                        v.status === 'Pending Approval' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <UserCheck className="w-3.5 h-3.5" />
                        )
                      }
                      onClick={() => handleApproveAndCheckIn(v.id)}
                    >
                      {v.status === 'Pending Approval'
                        ? 'Approuver & Check-in'
                        : 'Check-in rapide'}
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
