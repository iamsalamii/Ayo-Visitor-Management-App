import { useMemo, useState } from 'react';
import { CalendarClock, Eye, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Visit, VisitStatus } from '../../core/domain/types';
import { formatDuration } from '../../core/domain/stateMachines';
import { ReportExportPayload } from '../../core/export/exporters';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
import { ExportToolbar } from '../../shared/components/ExportToolbar';
import {
  Button,
  PageHeader,
  Select,
  StatusLabel,
  getVisitStatusTone,
} from '../../shared/components/UI';

export function VisitsListPage({
  preset = 'all',
}: {
  preset?: 'all' | 'upcoming' | 'pending' | 'active' | 'completed' | 'cancelled';
}) {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);

  const [statusFilter, setStatusFilter] = useState<string>('all');

  const getVisitor = (id: string) => domain.visitors.find((v) => v.id === id);
  const getHost = (id: string) => domain.employees.find((e) => e.id === id);
  const getSite = (id: string) => domain.sites.find((s) => s.id === id);

  const visits = useMemo(() => {
    return domain.visits.filter((v) => {
      if (activeSiteId !== 'all' && v.siteId !== activeSiteId) return false;
      if (preset === 'upcoming') {
        return v.status === 'Scheduled' || v.status === 'Approved';
      }
      if (preset === 'pending') return v.status === 'Pending Approval';
      if (preset === 'active') return v.status === 'Checked-in';
      if (preset === 'completed') return v.status === 'Checked-out';
      if (preset === 'cancelled') return v.status === 'Cancelled' || v.status === 'Rejected';
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      return true;
    });
  }, [domain.visits, activeSiteId, preset, statusFilter]);

  const titles: Record<typeof preset, string> = {
    all: 'Toutes les visites',
    upcoming: 'Visites attendues',
    pending: 'Visites en attente d’approbation',
    active: 'Visites actives (sur site)',
    completed: 'Visites terminées',
    cancelled: 'Visites annulées & refusées',
  };

  const buildExportPayload = (rows: Visit[]): ReportExportPayload<{
    code: string;
    visiteur: string;
    organisation: string;
    hote: string;
    site: string;
    date: string;
    heure: string;
    statut: string;
    dureeReelle: string | number;
  }> => ({
    filenameBase: `ayo-visites-${preset}`,
    title: titles[preset],
    subtitle: `${rows.length} visite(s)`,
    columns: [
      { key: 'code', header: 'Code' },
      { key: 'visiteur', header: 'Visiteur' },
      { key: 'organisation', header: 'Organisation' },
      { key: 'hote', header: 'Hôte' },
      { key: 'site', header: 'Site' },
      { key: 'date', header: 'Date' },
      { key: 'heure', header: 'Heure' },
      { key: 'statut', header: 'Statut' },
      { key: 'dureeReelle', header: 'Durée réelle (min)' },
    ],
    rows: rows.map((r) => {
      const vis = getVisitor(r.visitorId);
      const host = getHost(r.hostEmployeeId);
      const site = getSite(r.siteId);
      return {
        code: r.code,
        visiteur: vis ? `${vis.firstName} ${vis.lastName}` : r.visitorId,
        organisation: vis?.organization || '—',
        hote: host ? `${host.firstName} ${host.lastName}` : r.hostEmployeeId,
        site: site?.name || r.siteId,
        date: r.scheduledDate,
        heure: r.scheduledTime,
        statut: r.status,
        dureeReelle: r.actualDurationMinutes ?? '—',
      };
    }),
  });

  const columns: ColumnDef<Visit>[] = [
    {
      key: 'code',
      header: 'Visite',
      sortable: true,
      sortValue: (r) => r.code,
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-xs text-slate-900 dark:text-white">{r.code}</p>
          <p className="text-[11px] text-slate-400">{r.source}</p>
        </div>
      ),
    },
    {
      key: 'visitor',
      header: 'Visiteur',
      sortable: true,
      sortValue: (r) => getVisitor(r.visitorId)?.lastName || '',
      render: (r) => {
        const v = getVisitor(r.visitorId);
        return (
          <div>
            <p className="font-semibold">
              {v ? `${v.firstName} ${v.lastName}` : r.visitorId}
            </p>
            <p className="text-xs text-slate-500">{v?.organization}</p>
          </div>
        );
      },
    },
    {
      key: 'host',
      header: 'Hôte & Site',
      render: (r) => {
        const h = getHost(r.hostEmployeeId);
        const s = getSite(r.siteId);
        return (
          <div className="text-xs">
            <p className="font-medium">{h ? `${h.firstName} ${h.lastName}` : '—'}</p>
            <p className="text-slate-500">{s?.code}</p>
          </div>
        );
      },
    },
    {
      key: 'schedule',
      header: 'Planification',
      sortable: true,
      sortValue: (r) => `${r.scheduledDate} ${r.scheduledTime}`,
      render: (r) => (
        <div className="text-xs font-mono tabular-nums">
          <p>{r.scheduledDate}</p>
          <p className="text-slate-500">
            {r.scheduledTime} ({formatDuration(r.expectedDurationMinutes)})
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Statut',
      render: (r) => <StatusLabel label={r.status} tone={getVisitStatusTone(r.status)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
          <Button
            variant="ghost"
            size="sm"
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => navigate(`/app/visits/${r.id}`)}
          >
            Détails
          </Button>
        </div>
      ),
    },
  ];

  const statuses: VisitStatus[] = [
    'Scheduled',
    'Pending Approval',
    'Approved',
    'Checked-in',
    'Checked-out',
    'Rejected',
    'Cancelled',
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={titles[preset]}
        subtitle="Suivi complet du cycle de vie des visites et transitions contrôlées."
        actions={
          <>
            {can('invitations.create') && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => navigate('/app/invitations/new')}
              >
                Nouvelle invitation
              </Button>
            )}
          </>
        }
      />

      <DataTable
        data={visits}
        columns={columns}
        searchPlaceholder="Rechercher code VST, visiteur, organisation..."
        searchFilter={(r, q) => {
          const vis = getVisitor(r.visitorId);
          return `${r.code} ${vis?.firstName || ''} ${vis?.lastName || ''} ${vis?.organization || ''}`
            .toLowerCase()
            .includes(q);
        }}
        onRowClick={(r) => navigate(`/app/visits/${r.id}`)}
        renderExportToolbar={
          can('reports.export')
            ? (rows) => <ExportToolbar compact buildPayload={() => buildExportPayload(rows)} />
            : undefined
        }
        toolbarExtra={
          preset === 'all' ? (
            <Select
              aria-label="Filtrer par statut"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-48 px-3 py-1.5 text-xs"
            >
              <option value="all">Tous les statuts</option>
              {statuses.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </Select>
          ) : undefined
        }
        emptyTitle="Aucune visite dans cette vue"
        emptyDescription="Aucune visite ne correspond au filtre ou au site sélectionné."
        emptyAction={
          <Button
            variant="outline"
            icon={<CalendarClock className="w-4 h-4" />}
            onClick={() => navigate('/app/invitations/new')}
          >
            Créer une invitation
          </Button>
        }
      />
    </div>
  );
}
