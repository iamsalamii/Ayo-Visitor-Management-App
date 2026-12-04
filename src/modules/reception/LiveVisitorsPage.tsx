import { useMemo } from 'react';
import { Bell, Clock, LogOut, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Visit } from '../../core/domain/types';
import {
  calculateVisitDurationMinutes,
  formatDuration,
  isVisitOverdue,
} from '../../core/domain/stateMachines';
import { formatSiteTime } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
import { Button, PageHeader, StatusLabel } from '../../shared/components/UI';

export function LiveVisitorsPage() {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const language = useAppStore((s) => s.language);
  const simulatedNowIso = useAppStore((s) => s.simulatedNowIso);
  const extendVisitDuration = useAppStore((s) => s.extendVisitDuration);
  const notifyHostSimulated = useAppStore((s) => s.notifyHostSimulated);
  const performCheckOut = useAppStore((s) => s.performCheckOut);
  const pushToast = useAppStore((s) => s.pushToast);

  const liveVisits = useMemo(
    () =>
      domain.visits.filter(
        (v) => v.status === 'Checked-in' && (activeSiteId === 'all' || v.siteId === activeSiteId)
      ),
    [domain.visits, activeSiteId]
  );

  const getVisitor = (id: string) => domain.visitors.find((v) => v.id === id);
  const getHost = (id: string) => domain.employees.find((e) => e.id === id);
  const getSite = (id: string) => domain.sites.find((s) => s.id === id);
  const getZone = (id?: string) => domain.zones.find((z) => z.id === id);
  const getBadge = (id?: string) => domain.badges.find((b) => b.id === id);

  const columns: ColumnDef<Visit>[] = [
    {
      key: 'visitor',
      header: 'Visiteur',
      sortable: true,
      sortValue: (r) => getVisitor(r.visitorId)?.lastName || '',
      render: (r) => {
        const v = getVisitor(r.visitorId);
        return (
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">
              {v ? `${v.firstName} ${v.lastName}` : r.visitorId}
            </p>
            <p className="text-xs text-slate-500">{v?.organization}</p>
          </div>
        );
      },
    },
    {
      key: 'host',
      header: 'Hôte',
      render: (r) => {
        const h = getHost(r.hostEmployeeId);
        return <span className="text-xs font-medium">{h ? `${h.firstName} ${h.lastName}` : '—'}</span>;
      },
    },
    {
      key: 'siteZone',
      header: 'Site & Zone',
      render: (r) => {
        const s = getSite(r.siteId);
        const z = getZone(r.zoneId);
        return (
          <div className="text-xs">
            <p className="font-semibold">{s?.code}</p>
            <p className="text-slate-500">{z?.name || 'Accueil principal'}</p>
          </div>
        );
      },
    },
    {
      key: 'arrival',
      header: 'Arrivée',
      render: (r) => {
        const s = getSite(r.siteId);
        return (
          <span className="font-mono text-xs tabular-nums">
            {r.actualCheckInAt
              ? formatSiteTime(r.actualCheckInAt, s?.timezone || 'Europe/Paris', language)
              : '—'}
          </span>
        );
      },
    },
    {
      key: 'duration',
      header: 'Présence',
      sortable: true,
      sortValue: (r) =>
        r.actualCheckInAt ? calculateVisitDurationMinutes(r.actualCheckInAt, simulatedNowIso) : 0,
      render: (r) => {
        const mins = r.actualCheckInAt
          ? calculateVisitDurationMinutes(r.actualCheckInAt, simulatedNowIso)
          : 0;
        const overdue = isVisitOverdue(r, simulatedNowIso);
        return (
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold tabular-nums">
              {formatDuration(mins)}
            </span>
            {overdue && <StatusLabel label="Hors délai" tone="warning" />}
          </div>
        );
      },
    },
    {
      key: 'badge',
      header: 'Badge',
      render: (r) => {
        const b = getBadge(r.badgeId);
        return <span className="font-mono text-xs">{b?.badgeNumber || '—'}</span>;
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Contacter hôte pour ${r.code}`}
            icon={<Bell className="w-3.5 h-3.5" />}
            onClick={() => {
              notifyHostSimulated(r.id);
              pushToast({
                type: 'info',
                title: 'Hôte notifié (simulation)',
                description: 'Une notification locale a été enregistrée.',
              });
            }}
          />
          {can('visits.checkout') && (
            <>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Prolonger ${r.code}`}
                icon={<Clock className="w-3.5 h-3.5" />}
                onClick={() => {
                  extendVisitDuration(r.id, 30);
                  pushToast({ type: 'info', title: 'Visite prolongée (+30 min)' });
                }}
              >
                +30m
              </Button>
              <Button
                variant="outline"
                size="sm"
                icon={<LogOut className="w-3.5 h-3.5" />}
                onClick={() => {
                  const res = performCheckOut({ visitId: r.id, badgeReturned: true });
                  if (res.ok) {
                    pushToast({ type: 'success', title: 'Check-out rapide effectué' });
                  }
                }}
              >
                Sortie
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visiteurs actuellement présents (Live)"
        subtitle="Tableau opérationnel calculé depuis les check-ins actifs et durées en cours."
        actions={
          can('incidents.manage') && (
            <Button
              variant="outline"
              icon={<ShieldAlert className="w-4 h-4 text-amber-600" />}
              onClick={() => navigate('/app/security/incidents')}
            >
              Signaler un incident
            </Button>
          )
        }
      />

      <DataTable
        data={liveVisits}
        columns={columns}
        searchPlaceholder="Rechercher visiteur présent, hôte, badge..."
        searchFilter={(r, q) => {
          const v = getVisitor(r.visitorId);
          const h = getHost(r.hostEmployeeId);
          const b = getBadge(r.badgeId);
          return `${v?.firstName || ''} ${v?.lastName || ''} ${v?.organization || ''} ${h?.lastName || ''} ${b?.badgeNumber || ''}`
            .toLowerCase()
            .includes(q);
        }}
        onRowClick={(r) => navigate(`/app/visits/${r.id}`)}
        emptyTitle="Aucun visiteur présent"
        emptyDescription="Aucun visiteur n’est actuellement enregistré sur les sites sélectionnés."
      />
    </div>
  );
}
