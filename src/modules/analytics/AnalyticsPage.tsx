import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  computeDistributionByPurpose,
  computeDistributionBySite,
  computeDistributionByVisitorType,
  computeHostActivity,
  computePeakHours,
  filterVisitsBySiteAndPeriod,
} from '../../core/analytics/selectors';
import {
  calculateVisitDurationMinutes,
  extractTimeHm,
  formatDuration,
} from '../../core/domain/stateMachines';
import { ReportExportPayload } from '../../core/export/exporters';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ExportToolbar } from '../../shared/components/ExportToolbar';
import { Button, Card, PageHeader, Select } from '../../shared/components/UI';

export function AnalyticsPage({
  section = 'overview',
}: {
  section?: 'overview' | 'visitors' | 'sites' | 'hosts' | 'duration' | 'security';
}) {
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const language = useAppStore((s) => s.language);

  const [daysWindow, setDaysWindow] = useState<7 | 30 | 90>(30);
  const [visitorTypeFilter, setVisitorTypeFilter] = useState('all');
  const [purposeFilter, setPurposeFilter] = useState('all');

  const filteredVisits = useMemo(() => {
    return filterVisitsBySiteAndPeriod(domain.visits, activeSiteId, daysWindow, DEMO_TODAY).filter(
      (v) => {
        if (visitorTypeFilter !== 'all' && v.visitorTypeId !== visitorTypeFilter) return false;
        if (purposeFilter !== 'all' && v.purposeId !== purposeFilter) return false;
        return true;
      }
    );
  }, [domain.visits, activeSiteId, daysWindow, visitorTypeFilter, purposeFilter]);

  const metrics = useMemo(() => {
    const uniqueVisitors = new Set(filteredVisits.map((v) => v.visitorId));
    const countsPerVisitor = new Map<string, number>();
    filteredVisits.forEach((v) =>
      countsPerVisitor.set(v.visitorId, (countsPerVisitor.get(v.visitorId) || 0) + 1)
    );
    const repeatVisitors = Array.from(countsPerVisitor.values()).filter((c) => c > 1).length;
    const completed = filteredVisits.filter((v) => v.status === 'Checked-out');
    const durations = completed.map(
      (v) =>
        v.actualDurationMinutes ??
        (v.actualCheckInAt && v.actualCheckOutAt
          ? calculateVisitDurationMinutes(v.actualCheckInAt, v.actualCheckOutAt)
          : v.expectedDurationMinutes)
    );
    const avgDuration =
      durations.length > 0
        ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
        : 0;

    return {
      totalVisits: filteredVisits.length,
      uniqueVisitors: uniqueVisitors.size,
      repeatVisitors,
      checkIns: filteredVisits.filter(
        (v) => v.status === 'Checked-in' || v.status === 'Checked-out'
      ).length,
      checkOuts: completed.length,
      cancellations: filteredVisits.filter((v) => v.status === 'Cancelled').length,
      rejections: filteredVisits.filter((v) => v.status === 'Rejected').length,
      avgDuration,
    };
  }, [filteredVisits]);

  const bySite = useMemo(
    () => computeDistributionBySite(domain, filteredVisits),
    [domain, filteredVisits]
  );
  const byType = useMemo(
    () => computeDistributionByVisitorType(domain, filteredVisits, language),
    [domain, filteredVisits, language]
  );
  const byPurpose = useMemo(
    () => computeDistributionByPurpose(domain, filteredVisits, language),
    [domain, filteredVisits, language]
  );
  const byHost = useMemo(
    () => computeHostActivity(domain, filteredVisits),
    [domain, filteredVisits]
  );
  const peakHours = useMemo(() => computePeakHours(filteredVisits), [filteredVisits]);

  const titles: Record<typeof section, string> = {
    overview: 'Rapports & Statistiques globales',
    visitors: 'Analyse des Visiteurs',
    sites: 'Analyse par Site',
    hosts: 'Activité des Hôtes',
    duration: 'Durée des Visites',
    security: 'Rapports Sécurité & Refus',
  };

  const buildReportPayload = (): ReportExportPayload<{
    code: string;
    date: string;
    arrivee: string;
    depart: string;
    visiteur: string;
    telephone: string;
    organisation: string;
    site: string;
    hote: string;
    statut: string;
    dureeMin: number;
  }> => ({
    filenameBase: `ayo-rapport-${section}-${daysWindow}j`,
    title: titles[section],
    subtitle: `Période des ${daysWindow} derniers jours`,
    summaryItems: [
      { label: 'Total visites', value: metrics.totalVisits },
      { label: 'Visiteurs uniques', value: metrics.uniqueVisitors },
      { label: 'Durée moyenne', value: formatDuration(metrics.avgDuration) },
      { label: 'Annulations / Refus', value: `${metrics.cancellations} / ${metrics.rejections}` },
    ],
    columns: [
      { key: 'code', header: 'Code' },
      { key: 'date', header: 'Date' },
      { key: 'arrivee', header: 'Arrivée' },
      { key: 'depart', header: 'Départ' },
      { key: 'visiteur', header: 'Visiteur' },
      { key: 'telephone', header: 'Téléphone' },
      { key: 'organisation', header: 'Organisation' },
      { key: 'site', header: 'Site' },
      { key: 'hote', header: 'Hôte' },
      { key: 'statut', header: 'Statut' },
      { key: 'dureeMin', header: 'Durée (min)' },
    ],
    rows: filteredVisits.map((v) => {
      const vis = domain.visitors.find((x) => x.id === v.visitorId);
      const site = domain.sites.find((s) => s.id === v.siteId);
      const host = domain.employees.find((e) => e.id === v.hostEmployeeId);
      return {
        code: v.code,
        date: v.scheduledDate,
        arrivee: extractTimeHm(v.actualCheckInAt) || v.scheduledTime || '—',
        depart: extractTimeHm(v.actualCheckOutAt) || '—',
        visiteur: vis ? `${vis.firstName} ${vis.lastName}` : '',
        telephone: vis ? `${vis.phoneCountryCode} ${vis.phone}` : '—',
        organisation: vis?.organization || '—',
        site: site?.name || '',
        hote: host ? `${host.firstName} ${host.lastName}` : '',
        statut: v.status,
        dureeMin: v.actualDurationMinutes ?? v.expectedDurationMinutes,
      };
    }),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={titles[section]}
        subtitle="Calculé automatiquement selon les heures réelles d’arrivée et de sortie. Exportez en PDF, Excel, PowerPoint ou CSV."
        actions={
          <>
            <Button
              variant="outline"
              size="sm"
              icon={<Printer className="w-4 h-4" />}
              onClick={() => window.print()}
            >
              Imprimer
            </Button>
            {can('reports.export') && <ExportToolbar buildPayload={buildReportPayload} />}
          </>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4 flex flex-wrap items-center gap-3 no-print">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
          {([7, 30, 90] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDaysWindow(d)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                daysWindow === d
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {d} jours
            </button>
          ))}
        </div>

        <Select
          aria-label="Filtrer par type de visiteur"
          value={visitorTypeFilter}
          onChange={(e) => setVisitorTypeFilter(e.target.value)}
          className="w-56 px-3 py-2 text-xs"
        >
          <option value="all">Tous types de visiteurs</option>
          {domain.visitorTypes.map((vt) => (
            <option key={vt.id} value={vt.id}>
              {vt.labelFr}
            </option>
          ))}
        </Select>

        <Select
          aria-label="Filtrer par motif"
          value={purposeFilter}
          onChange={(e) => setPurposeFilter(e.target.value)}
          className="w-48 px-3 py-2 text-xs"
        >
          <option value="all">Tous motifs</option>
          {domain.visitPurposes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.labelFr}
            </option>
          ))}
        </Select>
      </Card>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 print-surface">
        <Card>
          <p className="text-xs text-slate-500">Total visites</p>
          <p className="text-2xl font-mono font-bold mt-1">{metrics.totalVisits}</p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Visiteurs uniques / récurrents</p>
          <p className="text-2xl font-mono font-bold mt-1">
            {metrics.uniqueVisitors}{' '}
            <span className="text-sm font-normal text-slate-400">/ {metrics.repeatVisitors}</span>
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Durée moyenne réelle</p>
          <p className="text-2xl font-mono font-bold mt-1">
            {formatDuration(metrics.avgDuration)}
          </p>
        </Card>
        <Card>
          <p className="text-xs text-slate-500">Annulations / Refus</p>
          <p className="text-2xl font-mono font-bold mt-1">
            {metrics.cancellations} <span className="text-sm font-normal text-slate-400">/ {metrics.rejections}</span>
          </p>
        </Card>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 print-surface">
        <Card>
          <h2 className="text-base font-bold mb-4">Volume par Site</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={bySite} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.4} />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" name="Visites" fill="#4338CA" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card>
          <h2 className="text-base font-bold mb-1">Affluence par heure d’arrivée</h2>
          <p className="text-xs text-slate-500 mb-3">
            Basée sur l’heure d’arrivée réelle enregistrée (ou l’heure prévue avant arrivée).
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakHours} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.4} />
                <XAxis dataKey="hour" tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" name="Arrivées" fill="#0284C7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <Card className="print-surface">
        <h2 className="text-base font-bold mb-4">Volume par Catégorie & Motif</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs">
          <div className="space-y-2">
            <p className="font-semibold text-slate-500">Par type de visiteur</p>
            {byType.map((t) => (
              <div key={t.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>{t.name}</span>
                <strong className="font-mono">{t.count}</strong>
              </div>
            ))}
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-slate-500">Par motif</p>
            {byPurpose.map((p) => (
              <div key={p.id} className="flex justify-between py-1 border-b border-slate-100 dark:border-slate-800">
                <span>{p.name}</span>
                <strong className="font-mono">{p.count}</strong>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <Card className="print-surface">
        <h2 className="text-base font-bold mb-3">Classement des Hôtes</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500">
                <th className="py-2">Hôte</th>
                <th className="py-2">Département</th>
                <th className="py-2 text-right">Visites reçues</th>
                <th className="py-2 text-right">Présents actuellement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {byHost.map((h) => (
                <tr key={h.hostId}>
                  <td className="py-2.5 font-semibold">{h.hostName}</td>
                  <td className="py-2.5 text-slate-500">{h.department}</td>
                  <td className="py-2.5 text-right font-mono">{h.totalVisits}</td>
                  <td className="py-2.5 text-right font-mono">{h.activeNow}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
