import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  LogOut,
  ShieldAlert,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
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
  computeDashboardKPIs,
  computeDistributionByPurpose,
  computeDistributionBySite,
  computeHostActivity,
  computePeakHours,
  computeVisitorEvolutionSeries,
  filterVisitsBySiteAndPeriod,
} from '../../core/analytics/selectors';
import { extractTimeHm, formatDuration, isVisitOverdue } from '../../core/domain/stateMachines';
import { t } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  PageHeader,
  StatusLabel,
  getVisitStatusTone,
} from '../../shared/components/UI';

export function DashboardPage() {
  const navigate = useNavigate();
  const { activeUser, can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const language = useAppStore((s) => s.language);
  const simulatedNowIso = useAppStore((s) => s.simulatedNowIso);

  const [periodDays, setPeriodDays] = useState<7 | 30 | 90>(7);
  const [showAdvancedDetails, setShowAdvancedDetails] = useState(false);

  const kpis = useMemo(
    () => computeDashboardKPIs(domain, activeSiteId, DEMO_TODAY, simulatedNowIso),
    [domain, activeSiteId, simulatedNowIso]
  );

  const periodVisits = useMemo(
    () => filterVisitsBySiteAndPeriod(domain.visits, activeSiteId, periodDays, DEMO_TODAY),
    [domain.visits, activeSiteId, periodDays]
  );

  const evolutionData = useMemo(
    () => computeVisitorEvolutionSeries(domain.visits, activeSiteId, periodDays, DEMO_TODAY),
    [domain.visits, activeSiteId, periodDays]
  );

  const siteDistribution = useMemo(
    () => computeDistributionBySite(domain, periodVisits),
    [domain, periodVisits]
  );

  const purposeDistribution = useMemo(
    () => computeDistributionByPurpose(domain, periodVisits, language),
    [domain, periodVisits, language]
  );

  const peakHours = useMemo(() => computePeakHours(periodVisits), [periodVisits]);
  const hostActivity = useMemo(
    () => computeHostActivity(domain, periodVisits).slice(0, 5),
    [domain, periodVisits]
  );

  const siteFilteredVisits = useMemo(
    () => domain.visits.filter((v) => activeSiteId === 'all' || v.siteId === activeSiteId),
    [domain.visits, activeSiteId]
  );

  const liveVisitors = useMemo(
    () => siteFilteredVisits.filter((v) => v.status === 'Checked-in'),
    [siteFilteredVisits]
  );

  const imminentArrivals = useMemo(
    () =>
      siteFilteredVisits.filter(
        (v) =>
          v.scheduledDate === DEMO_TODAY &&
          (v.status === 'Scheduled' || v.status === 'Approved')
      ),
    [siteFilteredVisits]
  );

  const recentCheckOuts = useMemo(
    () => siteFilteredVisits.filter((v) => v.status === 'Checked-out').slice(0, 4),
    [siteFilteredVisits]
  );

  const pendingApprovals = useMemo(
    () =>
      domain.approvals.filter(
        (a) => a.status === 'Pending' && (activeSiteId === 'all' || a.siteId === activeSiteId)
      ),
    [domain.approvals, activeSiteId]
  );

  const recentAlerts = useMemo(
    () =>
      domain.incidents
        .filter(
          (i) => i.status !== 'Closed' && (activeSiteId === 'all' || i.siteId === activeSiteId)
        )
        .slice(0, 4),
    [domain.incidents, activeSiteId]
  );

  const getVisitorName = (id: string) => {
    const v = domain.visitors.find((x) => x.id === id);
    return v ? `${v.firstName} ${v.lastName}` : id;
  };

  const getVisitorOrg = (id: string) =>
    domain.visitors.find((x) => x.id === id)?.organization || '';

  const getSiteCode = (id: string) =>
    domain.sites.find((s) => s.id === id)?.code || id;

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${language === 'fr' ? 'Bonjour' : 'Hello'}, ${activeUser?.firstName || 'Équipe'}`}
        subtitle="Enregistrez un visiteur, saisissez son heure d’arrivée ou de départ, ou imprimez vos rapports."
        actions={
          can('visitors.create') ? (
            <Button
              variant="primary"
              icon={<UserPlus className="w-4 h-4" />}
              onClick={() => navigate('/app/visitors/new')}
            >
              Nouveau visiteur
            </Button>
          ) : can('visits.checkin') ? (
            <Button
              variant="primary"
              icon={<UserCheck className="w-4 h-4" />}
              onClick={() => navigate('/app/reception/check-in')}
            >
              Enregistrer une arrivée
            </Button>
          ) : null
        }
      />

      {/* 4 Clear Everyday Actions */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {can('visitors.create') && (
          <button
            type="button"
            onClick={() => navigate('/app/visitors/new')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-400 transition-colors flex items-center gap-3.5 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 flex items-center justify-center shrink-0 group-hover:bg-indigo-700 group-hover:text-white transition-colors">
              <UserPlus className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Nouveau visiteur
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Nom, téléphone & horaires
              </p>
            </div>
          </button>
        )}
        {can('visits.checkin') && (
          <button
            type="button"
            onClick={() => navigate('/app/reception/check-in')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-400 transition-colors flex items-center gap-3.5 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
              <UserCheck className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Entrées / À pied
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Check-in ou sans rendez-vous
              </p>
            </div>
          </button>
        )}
        {can('visits.checkout') && (
          <button
            type="button"
            onClick={() => navigate('/app/reception/check-out')}
            className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-amber-400 transition-colors flex items-center gap-3.5 cursor-pointer group"
          >
            <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 group-hover:bg-amber-600 group-hover:text-white transition-colors">
              <LogOut className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Enregistrer un départ
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Heure de sortie & durée
              </p>
            </div>
          </button>
        )}
        <button
          type="button"
          onClick={() => navigate('/app/analytics')}
          className="text-left p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-sky-400 transition-colors flex items-center gap-3.5 cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-xl bg-sky-50 dark:bg-sky-950/70 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0 group-hover:bg-sky-600 group-hover:text-white transition-colors">
            <BarChart3 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Rapports & Exports
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              PDF, Excel ou PowerPoint
            </p>
          </div>
        </button>
      </div>

      {/* 4 Essential KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <button
          type="button"
          onClick={() => navigate('/app/reception/live-visitors')}
          className="text-left rounded-2xl p-5 bg-indigo-700 hover:bg-indigo-800 text-white transition-colors flex flex-col justify-between min-h-[136px] cursor-pointer group"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-indigo-100">
              {t('dash.presentNow', language)}
            </span>
            <span className="w-8 h-8 rounded-full bg-white text-indigo-800 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-4xl font-display font-bold font-mono tabular-nums tracking-tight">
              {kpis.currentlyPresent}
            </p>
            <p className="text-xs text-indigo-100/90 mt-1">
              {kpis.overdueVisits > 0
                ? `${kpis.overdueVisits} visite dépasse la durée prévue`
                : 'Tous dans les horaires prévus'}
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/app/visitors')}
          className="text-left rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex flex-col justify-between min-h-[136px] cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              {t('dash.visitorsToday', language)}
            </span>
            <span className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpis.totalVisitorsToday}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {kpis.expectedVisitsToday} attendu(s) · {kpis.completedVisits} parti(s)
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/app/analytics')}
          className="text-left rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex flex-col justify-between min-h-[136px] cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Durée moyenne réelle
            </span>
            <span className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatDuration(kpis.averageDurationMinutes)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Calculée selon arrivée et départ
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => navigate('/app/approvals')}
          className="text-left rounded-2xl p-5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-indigo-300 dark:hover:border-indigo-700 transition-colors flex flex-col justify-between min-h-[136px] cursor-pointer"
        >
          <div className="flex items-start justify-between gap-2">
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Demandes & Badges
            </span>
            <span className="w-8 h-8 rounded-full border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <ArrowUpRight className="w-4 h-4" />
            </span>
          </div>
          <div>
            <p className="text-3xl font-display font-bold font-mono tabular-nums text-slate-900 dark:text-white">
              {kpis.pendingApprovals}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {kpis.unreturnedBadges} badge(s) non restitué(s)
            </p>
          </div>
        </button>
      </div>

      {/* Two Clear Operational Lists */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Présents sur place ({liveVisitors.length})
              </h2>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/app/reception/live-visitors')}
            >
              Tout voir
            </Button>
          </div>
          {liveVisitors.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Aucun visiteur présent sur site actuellement.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {liveVisitors.slice(0, 5).map((v) => {
                const overdue = isVisitOverdue(v, simulatedNowIso);
                const org = getVisitorOrg(v.visitorId);
                return (
                  <div
                    key={v.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {getVisitorName(v.visitorId)}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        Arrivé à <span className="font-mono">{extractTimeHm(v.actualCheckInAt) || '—'}</span>
                        {org ? ` · ${org}` : ''} · {getSiteCode(v.siteId)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {overdue && <StatusLabel label="Hors délai" tone="warning" />}
                      {can('visits.checkout') ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/app/reception/check-out?visitId=${v.id}`)}
                        >
                          Départ
                        </Button>
                      ) : (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => navigate(`/app/visits/${v.id}`)}
                        >
                          Détails
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Attendus aujourd’hui ({imminentArrivals.length})
              </h2>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => navigate('/app/reception/check-in')}
            >
              Ouvrir Check-in
            </Button>
          </div>
          {imminentArrivals.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Aucune arrivée attendue restante aujourd’hui.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {imminentArrivals.map((v) => (
                <div key={v.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                      {getVisitorName(v.visitorId)}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                      Prévu à {v.scheduledTime} · {getSiteCode(v.siteId)}
                    </p>
                  </div>
                  <StatusLabel label={v.status} tone={getVisitStatusTone(v.status)} />
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      {/* Essential Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Visites des {periodDays} derniers jours
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Suivi quotidien des passages enregistrés
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
              {([7, 30, 90] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setPeriodDays(d)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    periodDays === d
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {d}j
                </button>
              ))}
            </div>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={evolutionData} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.5} />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar
                  dataKey="total"
                  name="Visites"
                  fill="#4338CA"
                  radius={[8, 8, 2, 2]}
                  maxBarSize={42}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card className="lg:col-span-5 flex flex-col">
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Affluence par heure d’arrivée
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Calculée selon l’heure d’arrivée saisie
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/app/analytics')}
              aria-label="Ouvrir les statistiques détaillées"
              className="w-8 h-8 rounded-full bg-indigo-700 hover:bg-indigo-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={peakHours} margin={{ top: 8, right: 4, left: -24, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" opacity={0.5} />
                <XAxis
                  dataKey="hour"
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 10, fill: '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: '12px',
                    border: '1px solid #E2E8F0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Arrivées" fill="#0284C7" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      {/* Collapsible Secondary Details */}
      <div className="flex justify-center">
        <button
          type="button"
          onClick={() => setShowAdvancedDetails((v) => !v)}
          aria-expanded={showAdvancedDetails}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <span>
            {showAdvancedDetails ? 'Masquer les détails complémentaires' : 'Voir plus de détails (approbations, départs, sites)'}
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform ${showAdvancedDetails ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {showAdvancedDetails && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Derniers départs enregistrés
              </h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/app/visits/completed')}>
                Historique
              </Button>
            </div>
            {recentCheckOuts.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">Aucun départ récent.</p>
            ) : (
              <div className="space-y-2.5">
                {recentCheckOuts.map((v) => (
                  <div
                    key={v.id}
                    className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">
                        {getVisitorName(v.visitorId)}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500">
                        {extractTimeHm(v.actualCheckInAt) || '—'} →{' '}
                        {extractTimeHm(v.actualCheckOutAt) || '—'} ·{' '}
                        {formatDuration(v.actualDurationMinutes || 0)}
                      </p>
                    </div>
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Approbations & Alertes
              </h2>
              <Button variant="ghost" size="sm" onClick={() => navigate('/app/approvals')}>
                Traiter
              </Button>
            </div>
            <div className="space-y-2.5">
              {pendingApprovals.map((app) => (
                <div
                  key={app.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">
                      {getVisitorName(app.visitorId)}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      Demandé par {app.requestedByName}
                    </p>
                  </div>
                  <StatusLabel label="En attente" tone="warning" />
                </div>
              ))}
              {recentAlerts.slice(0, 2).map((inc) => (
                <div
                  key={inc.id}
                  className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold flex items-center gap-1.5">
                      <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                      <span className="font-mono">{inc.code}</span>
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-1">
                      {inc.description}
                    </p>
                  </div>
                  <StatusLabel
                    label={inc.severity}
                    tone={inc.severity === 'High' || inc.severity === 'Critical' ? 'danger' : 'warning'}
                  />
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white mb-3">
              Sites, Motifs & Hôtes
            </h2>
            <div className="space-y-2.5 text-xs">
              {siteDistribution.map((s) => (
                <div key={s.id} className="flex items-center justify-between">
                  <span className="text-slate-600 dark:text-slate-300 truncate">
                    {s.code} · {s.name.split('—')[0]}
                  </span>
                  <span className="font-mono font-semibold">{s.count} visites</span>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-x-3 gap-y-1 text-slate-500">
                {purposeDistribution.slice(0, 3).map((p) => (
                  <span key={p.id}>
                    {p.name} : <strong className="font-mono text-slate-900 dark:text-white">{p.count}</strong>
                  </span>
                ))}
              </div>
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1">
                {hostActivity.slice(0, 3).map((h) => (
                  <div key={h.hostId} className="flex items-center justify-between">
                    <span className="text-slate-700 dark:text-slate-300 truncate">{h.hostName}</span>
                    <span className="font-mono font-semibold">{h.totalVisits}</span>
                  </div>
                ))}
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
