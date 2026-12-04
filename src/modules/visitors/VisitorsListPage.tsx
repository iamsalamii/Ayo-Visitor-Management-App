import { useMemo, useState } from 'react';
import { Archive, Eye, Plus, Printer, ShieldAlert, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Visitor } from '../../core/domain/types';
import { ReportExportPayload } from '../../core/export/exporters';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
import { ExportToolbar } from '../../shared/components/ExportToolbar';
import { VisitorPrintSheet } from '../../shared/components/VisitorPrintSheet';
import {
  Button,
  Card,
  PageHeader,
  Select,
  StatusLabel,
} from '../../shared/components/UI';

export function VisitorsListPage({ mode = 'all' }: { mode?: 'all' | 'categories' | 'blacklist' }) {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const language = useAppStore((s) => s.language);
  const archiveVisitor = useAppStore((s) => s.archiveVisitor);
  const pushToast = useAppStore((s) => s.pushToast);

  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>(
    mode === 'blacklist' ? 'Restricted' : 'all'
  );
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [printVisitors, setPrintVisitors] = useState<Visitor[]>([]);

  const visitCounts = useMemo(() => {
    const map = new Map<string, { count: number; lastDate?: string }>();
    domain.visits.forEach((v) => {
      const prev = map.get(v.visitorId) || { count: 0 };
      const lastDate =
        !prev.lastDate || v.scheduledDate > prev.lastDate ? v.scheduledDate : prev.lastDate;
      map.set(v.visitorId, { count: prev.count + 1, lastDate });
    });
    return map;
  }, [domain.visits]);

  const filteredVisitors = useMemo(() => {
    return domain.visitors.filter((v) => {
      if (mode === 'blacklist') return v.status === 'Restricted';
      if (typeFilter !== 'all' && v.visitorTypeId !== typeFilter) return false;
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      return true;
    });
  }, [domain.visitors, mode, typeFilter, statusFilter]);

  const selectedVisitors = useMemo(
    () => domain.visitors.filter((v) => selectedIds.includes(v.id)),
    [domain.visitors, selectedIds]
  );

  const getTypeLabel = (typeId: string) => {
    const vt = domain.visitorTypes.find((t) => t.id === typeId);
    return vt ? (language === 'fr' ? vt.labelFr : vt.labelEn) : typeId;
  };

  const handleBulkArchive = () => {
    let archived = 0;
    selectedIds.forEach((id) => {
      const res = archiveVisitor(id);
      if (res.ok) archived += 1;
    });
    setSelectedIds([]);
    pushToast({
      type: 'info',
      title: `${archived} visiteur(s) archivé(s)`,
      description: 'Les visiteurs actuellement présents sur site n’ont pas été archivés.',
    });
  };

  const buildExportPayload = (rows: Visitor[]): ReportExportPayload<{
    id: string;
    nom: string;
    telephone: string;
    email: string;
    organisation: string;
    type: string;
    visites: number;
    statut: string;
  }> => {
    const targetRows = selectedVisitors.length > 0 ? selectedVisitors : rows;
    return {
      filenameBase:
        selectedVisitors.length > 0
          ? `ayo-visiteurs-selection-${selectedVisitors.length}`
          : 'ayo-visiteurs',
      title:
        selectedVisitors.length > 0
          ? `Visiteurs sélectionnés (${selectedVisitors.length})`
          : 'Répertoire des visiteurs',
      subtitle: `${targetRows.length} fiche(s) visiteur`,
      summaryItems: [
        { label: 'Total exporté', value: targetRows.length },
        { label: 'Actifs', value: targetRows.filter((v) => v.status === 'Active').length },
        { label: 'Restreints', value: targetRows.filter((v) => v.status === 'Restricted').length },
      ],
      columns: [
        { key: 'nom', header: 'Nom complet' },
        { key: 'telephone', header: 'Téléphone' },
        { key: 'email', header: 'E-mail' },
        { key: 'organisation', header: 'Organisation' },
        { key: 'type', header: 'Catégorie' },
        { key: 'visites', header: 'Visites' },
        { key: 'statut', header: 'Statut' },
      ],
      rows: targetRows.map((r) => ({
        id: r.id,
        nom: `${r.firstName} ${r.lastName}`,
        telephone: `${r.phoneCountryCode} ${r.phone}`,
        email: r.email || '—',
        organisation: r.organization || '—',
        type: getTypeLabel(r.visitorTypeId),
        visites: visitCounts.get(r.id)?.count || 0,
        statut: r.status,
      })),
    };
  };

  const columns: ColumnDef<Visitor>[] = [
    {
      key: 'name',
      header: 'Visiteur',
      sortable: true,
      sortValue: (r) => `${r.lastName} ${r.firstName}`,
      render: (r) => (
        <div>
          <p className="font-semibold text-slate-900 dark:text-white">
            {r.firstName} {r.lastName}
          </p>
          <p className="text-xs text-slate-500 font-mono">{r.id}</p>
        </div>
      ),
    },
    {
      key: 'organization',
      header: 'Organisation',
      sortable: true,
      sortValue: (r) => r.organization || '',
      render: (r) => (
        <div>
          <p className="font-medium">{r.organization || '—'}</p>
          {r.jobTitle && <p className="text-xs text-slate-500">{r.jobTitle}</p>}
        </div>
      ),
    },
    {
      key: 'contact',
      header: 'Coordonnées',
      render: (r) => (
        <div className="text-xs">
          <p className="font-mono font-semibold text-slate-900 dark:text-white">
            {r.phoneCountryCode} {r.phone}
          </p>
          <p className="text-slate-500">{r.email || 'E-mail non renseigné'}</p>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Catégorie',
      sortable: true,
      sortValue: (r) => getTypeLabel(r.visitorTypeId),
      render: (r) => <span className="text-xs font-medium">{getTypeLabel(r.visitorTypeId)}</span>,
    },
    {
      key: 'visits',
      header: 'Visites',
      align: 'right',
      sortable: true,
      sortValue: (r) => visitCounts.get(r.id)?.count || 0,
      render: (r) => {
        const info = visitCounts.get(r.id);
        return (
          <div className="text-right font-mono tabular-nums text-xs">
            <p className="font-semibold text-slate-900 dark:text-white">{info?.count || 0}</p>
            <p className="text-slate-400">{info?.lastDate || '—'}</p>
          </div>
        );
      },
    },
    {
      key: 'status',
      header: 'Statut',
      render: (r) => (
        <StatusLabel
          label={r.status}
          tone={r.status === 'Active' ? 'success' : r.status === 'Restricted' ? 'danger' : 'neutral'}
        />
      ),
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
            aria-label={`Imprimer la fiche de ${r.firstName} ${r.lastName}`}
            icon={<Printer className="w-3.5 h-3.5" />}
            onClick={() => setPrintVisitors([r])}
          >
            Imprimer
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Voir ${r.firstName} ${r.lastName}`}
            icon={<Eye className="w-3.5 h-3.5" />}
            onClick={() => navigate(`/app/visitors/${r.id}`)}
          >
            Voir
          </Button>
        </div>
      ),
    },
  ];

  const activeCount = domain.visitors.filter((v) => v.status === 'Active').length;
  const restrictedCount = domain.visitors.filter((v) => v.status === 'Restricted').length;
  const archivedCount = domain.visitors.filter((v) => v.status === 'Archived').length;

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          mode === 'blacklist'
            ? 'Visiteurs sous restriction'
            : mode === 'categories'
            ? 'Catégories de visiteurs'
            : 'Répertoire des visiteurs'
        }
        subtitle={
          mode === 'blacklist'
            ? 'Personnes faisant l’objet d’une restriction d’accès sur un ou plusieurs sites.'
            : 'Cochez un ou plusieurs visiteurs pour imprimer uniquement leur fiche, ou exportez en PDF, Excel et PowerPoint.'
        }
        actions={
          <>
            {can('visitors.create') && (
              <Button
                variant="primary"
                icon={<UserPlus className="w-4 h-4" />}
                onClick={() => navigate('/app/visitors/new')}
              >
                Nouveau visiteur
              </Button>
            )}
          </>
        }
      />

      {mode === 'categories' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {domain.visitorTypes.map((vt) => {
            const count = domain.visitors.filter((v) => v.visitorTypeId === vt.id).length;
            return (
              <Card
                key={vt.id}
                className="flex flex-col justify-between hover:border-indigo-300 transition-colors"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-slate-400">{vt.code}</span>
                    <StatusLabel
                      label={vt.active ? 'Actif' : 'Inactif'}
                      tone={vt.active ? 'success' : 'neutral'}
                    />
                  </div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white mt-2">
                    {language === 'fr' ? vt.labelFr : vt.labelEn}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {vt.requiresApprovalByDefault ? 'Approbation requise' : 'Approbation standard'} ·{' '}
                    {vt.requiresEscort ? 'Escorte requise' : 'Sans escorte'}
                  </p>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-lg font-mono font-bold tabular-nums">{count}</span>
                  <Button variant="ghost" size="sm" onClick={() => setTypeFilter(vt.id)}>
                    Filtrer
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Summary Strip */}
      {mode !== 'blacklist' && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <button
            type="button"
            onClick={() => setStatusFilter('all')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 cursor-pointer"
          >
            <p className="text-xs font-medium text-indigo-700 dark:text-indigo-400">Total visiteurs</p>
            <p className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
              {domain.visitors.length}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('Active')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-300 cursor-pointer"
          >
            <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400">Actifs</p>
            <p className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
              {activeCount}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('Restricted')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-red-300 cursor-pointer"
          >
            <p className="text-xs font-medium text-red-700 dark:text-red-400">Restreints</p>
            <p className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
              {restrictedCount}
            </p>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('Archived')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-slate-400 cursor-pointer"
          >
            <p className="text-xs font-medium text-slate-500">Archivés</p>
            <p className="text-2xl font-display font-bold font-mono tabular-nums mt-1">
              {archivedCount}
            </p>
          </button>
        </div>
      )}

      <DataTable
        data={filteredVisitors}
        columns={columns}
        searchPlaceholder="Rechercher nom, téléphone, organisation..."
        searchFilter={(r, q) =>
          `${r.firstName} ${r.lastName} ${r.phone} ${r.organization} ${r.email} ${r.id}`
            .toLowerCase()
            .includes(q)
        }
        selectable
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        renderExportToolbar={
          can('reports.export')
            ? (rows) => (
                <ExportToolbar
                  compact
                  label={
                    selectedVisitors.length > 0
                      ? `Exporter (${selectedVisitors.length})`
                      : 'Exporter'
                  }
                  buildPayload={() => buildExportPayload(rows)}
                />
              )
            : undefined
        }
        onRowClick={(r) => navigate(`/app/visitors/${r.id}`)}
        toolbarExtra={
          <div className="flex flex-wrap items-center gap-2">
            {mode !== 'blacklist' && (
              <Select
                aria-label="Filtrer par catégorie"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                className="w-48 px-3 py-1.5 text-xs"
              >
                <option value="all">Toutes catégories</option>
                {domain.visitorTypes.map((vt) => (
                  <option key={vt.id} value={vt.id}>
                    {language === 'fr' ? vt.labelFr : vt.labelEn}
                  </option>
                ))}
              </Select>
            )}
            {selectedVisitors.length > 0 && (
              <Button
                variant="primary"
                size="sm"
                icon={<Printer className="w-3.5 h-3.5" />}
                onClick={() => setPrintVisitors(selectedVisitors)}
              >
                Imprimer la sélection ({selectedVisitors.length})
              </Button>
            )}
            {selectedIds.length > 0 && can('visitors.archive') && (
              <Button
                variant="outline"
                size="sm"
                icon={<Archive className="w-3.5 h-3.5" />}
                onClick={handleBulkArchive}
              >
                Archiver ({selectedIds.length})
              </Button>
            )}
            {mode === 'blacklist' && can('incidents.manage') && (
              <Button
                variant="outline"
                size="sm"
                icon={<ShieldAlert className="w-3.5 h-3.5" />}
                onClick={() => navigate('/app/security/restrictions')}
              >
                Gérer les restrictions
              </Button>
            )}
          </div>
        }
        emptyTitle="Aucun visiteur correspondant"
        emptyDescription="Aucun profil visiteur ne correspond aux filtres actifs."
        emptyAction={
          can('visitors.create') ? (
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => navigate('/app/visitors/new')}
            >
              Enregistrer un visiteur
            </Button>
          ) : undefined
        }
      />

      <VisitorPrintSheet
        open={printVisitors.length > 0}
        onClose={() => setPrintVisitors([])}
        visitors={printVisitors}
      />
    </div>
  );
}
