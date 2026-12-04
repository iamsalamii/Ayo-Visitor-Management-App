import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Plus,
  ShieldAlert,
} from 'lucide-react';
import { computeDashboardKPIs } from '../../core/analytics/selectors';
import {
  IncidentCategory,
  IncidentSeverity,
  IncidentStatus,
} from '../../core/domain/types';
import { INCIDENT_TRANSITIONS } from '../../core/domain/stateMachines';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ExportToolbar } from '../../shared/components/ExportToolbar';
import {
  Button,
  Card,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function SecurityPages({
  view = 'overview',
}: {
  view?: 'overview' | 'restrictions' | 'incidents' | 'logs' | 'roll-call';
}) {
  const { can, accessibleSites } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const simulatedNowIso = useAppStore((s) => s.simulatedNowIso);
  const createRestriction = useAppStore((s) => s.createRestriction);
  const toggleRestriction = useAppStore((s) => s.toggleRestriction);
  const createIncident = useAppStore((s) => s.createIncident);
  const transitionIncidentStatus = useAppStore((s) => s.transitionIncidentStatus);
  const pushToast = useAppStore((s) => s.pushToast);

  // Restriction Modal
  const [rstOpen, setRstOpen] = useState(false);
  const [rstVisitorId, setRstVisitorId] = useState(domain.visitors[0]?.id || '');
  const [rstReason, setRstReason] = useState('');
  const [rstScope, setRstScope] = useState<'All Sites' | 'Site Specific'>('All Sites');
  const [rstSiteId, setRstSiteId] = useState(accessibleSites[0]?.id || '');

  // Incident Modal
  const [incOpen, setIncOpen] = useState(false);
  const [incCategory, setIncCategory] = useState<IncidentCategory>('Access Denied');
  const [incSeverity, setIncSeverity] = useState<IncidentSeverity>('Medium');
  const [incSiteId, setIncSiteId] = useState(
    activeSiteId !== 'all' ? activeSiteId : accessibleSites[0]?.id || domain.sites[0]?.id || ''
  );
  const [incDesc, setIncDesc] = useState('');

  // Roll Call simulation state (local checklist)
  const [accountedVisitIds, setAccountedVisitIds] = useState<string[]>([]);

  const kpis = useMemo(
    () => computeDashboardKPIs(domain, activeSiteId, DEMO_TODAY, simulatedNowIso),
    [domain, activeSiteId, simulatedNowIso]
  );

  const incidents = useMemo(
    () =>
      domain.incidents.filter((i) => activeSiteId === 'all' || i.siteId === activeSiteId),
    [domain.incidents, activeSiteId]
  );

  const presentVisits = useMemo(
    () =>
      domain.visits.filter(
        (v) => v.status === 'Checked-in' && (activeSiteId === 'all' || v.siteId === activeSiteId)
      ),
    [domain.visits, activeSiteId]
  );

  const handleCreateRestriction = () => {
    if (!rstReason.trim()) {
      pushToast({ type: 'warning', title: 'Motif requis' });
      return;
    }
    const res = createRestriction({
      visitorId: rstVisitorId,
      reason: rstReason,
      startDate: DEMO_TODAY,
      scope: rstScope,
      siteId: rstScope === 'Site Specific' ? rstSiteId : undefined,
    });
    if (res.ok) {
      pushToast({ type: 'success', title: 'Restriction d’accès créée' });
      setRstOpen(false);
      setRstReason('');
    }
  };

  const handleCreateIncident = () => {
    if (!incDesc.trim()) {
      pushToast({ type: 'warning', title: 'Description requise' });
      return;
    }
    const res = createIncident({
      category: incCategory,
      severity: incSeverity,
      siteId: incSiteId,
      description: incDesc,
      assigneeName: 'Nadia Benali',
    });
    if (res.ok) {
      pushToast({ type: 'success', title: `Incident ${res.data?.code} déclaré` });
      setIncOpen(false);
      setIncDesc('');
    }
  };

  if (view === 'roll-call') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Appel d’urgence (Simulation)"
          subtitle="Liste des visiteurs actuellement présents pour vérification démonstrative par site."
          actions={
            can('reports.export') && (
              <ExportToolbar
                compact
                label="Exporter la liste"
                buildPayload={() => ({
                  filenameBase: 'ayo-appel-urgence',
                  title: 'Appel d’urgence — Visiteurs présents',
                  subtitle: `${presentVisits.length} visiteur(s) présent(s)`,
                  columns: [
                    { key: 'visite', header: 'Visite' },
                    { key: 'visiteur', header: 'Visiteur' },
                    { key: 'telephone', header: 'Téléphone' },
                    { key: 'organisation', header: 'Organisation' },
                    { key: 'site', header: 'Site' },
                    { key: 'pointage', header: 'Statut appel' },
                  ],
                  rows: presentVisits.map((v) => {
                    const vis = domain.visitors.find((x) => x.id === v.visitorId);
                    const site = domain.sites.find((s) => s.id === v.siteId);
                    return {
                      visite: v.code,
                      visiteur: `${vis?.firstName || ''} ${vis?.lastName || ''}`,
                      telephone: vis ? `${vis.phoneCountryCode} ${vis.phone}` : '—',
                      organisation: vis?.organization || '—',
                      site: site?.name || '',
                      pointage: accountedVisitIds.includes(v.id) ? 'Présent vérifié' : 'À vérifier',
                    };
                  }),
                })}
              />
            )
          }
        />

        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            <strong>Avertissement de transparence :</strong> Cette vue constitue une simulation
            frontend basée sur les données locales de démonstration. Elle ne remplace pas un
            système de sécurité incendie ou d’évacuation certifié.
          </span>
        </div>

        <Card>
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm font-bold">
              Personnes présentes sur le périmètre :{' '}
              <span className="font-mono">
                {accountedVisitIds.filter((id) => presentVisits.some((v) => v.id === id)).length} /{' '}
                {presentVisits.length} vérifiées
              </span>
            </p>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {presentVisits.map((v) => {
              const vis = domain.visitors.find((x) => x.id === v.visitorId);
              const site = domain.sites.find((s) => s.id === v.siteId);
              const checked = accountedVisitIds.includes(v.id);
              return (
                <label
                  key={v.id}
                  className="py-3 flex items-center justify-between gap-3 cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setAccountedVisitIds((prev) =>
                          prev.includes(v.id) ? prev.filter((x) => x !== v.id) : [...prev, v.id]
                        )
                      }
                    />
                    <div>
                      <p className="font-semibold text-sm">
                        {vis?.firstName} {vis?.lastName}
                      </p>
                      <p className="text-xs text-slate-500">
                        {vis?.organization} · {site?.name}
                      </p>
                    </div>
                  </div>
                  <StatusLabel
                    label={checked ? 'Vérifié (démo)' : 'À pointer'}
                    tone={checked ? 'success' : 'warning'}
                  />
                </label>
              );
            })}
          </div>
        </Card>
      </div>
    );
  }

  if (view === 'restrictions') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Restrictions d’accès (Liste restreinte)"
          subtitle="Règles simulées bloquant la création d’invitations ou le check-in."
          actions={
            can('incidents.manage') && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setRstOpen(true)}
              >
                Ajouter une restriction
              </Button>
            )
          }
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {domain.restrictions.map((r) => (
            <Card key={r.id} className="space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold text-base">{r.visitorName}</h3>
                  <p className="text-xs text-slate-500">
                    Portée : {r.scope}{' '}
                    {r.siteId ? `(${domain.sites.find((s) => s.id === r.siteId)?.code})` : ''} ·
                    Depuis <span className="font-mono">{r.startDate}</span>
                  </p>
                </div>
                <StatusLabel
                  label={r.active ? 'Active' : 'Levée'}
                  tone={r.active ? 'danger' : 'neutral'}
                />
              </div>
              <p className="text-sm text-slate-700 dark:text-slate-300">{r.reason}</p>
              <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                <span className="text-slate-400">Par {r.createdBy}</span>
                {can('incidents.manage') && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      toggleRestriction(r.id);
                      pushToast({ type: 'info', title: 'Statut de restriction mis à jour' });
                    }}
                  >
                    {r.active ? 'Lever la restriction' : 'Réactiver'}
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>

        <Modal
          open={rstOpen}
          onClose={() => setRstOpen(false)}
          title="Nouvelle restriction d’accès simulée"
          footer={
            <>
              <Button variant="outline" onClick={() => setRstOpen(false)}>
                Annuler
              </Button>
              <Button variant="danger" onClick={handleCreateRestriction}>
                Activer la restriction
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            <div>
              <label className={labelClassName}>Visiteur</label>
              <Select
                value={rstVisitorId}
                onChange={(e) => setRstVisitorId(e.target.value)}
                className={inputClassName}
              >
                {domain.visitors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.firstName} {v.lastName} ({v.organization})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Portée</label>
              <Select
                value={rstScope}
                onChange={(e) => setRstScope(e.target.value as 'All Sites' | 'Site Specific')}
                className={inputClassName}
              >
                <option value="All Sites">Tous les sites</option>
                <option value="Site Specific">Site spécifique</option>
              </Select>
            </div>
            {rstScope === 'Site Specific' && (
              <div>
                <label className={labelClassName}>Site concerné</label>
                <Select
                  value={rstSiteId}
                  onChange={(e) => setRstSiteId(e.target.value)}
                  className={inputClassName}
                >
                  {domain.sites.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <label className={labelClassName}>Motif *</label>
              <textarea
                rows={3}
                value={rstReason}
                onChange={(e) => setRstReason(e.target.value)}
                className={inputClassName}
              />
            </div>
          </div>
        </Modal>
      </div>
    );
  }

  if (view === 'logs') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Journaux d’activité & d’accès simulés"
          subtitle="Traçabilité chronologique des actions et événements de sécurité."
          actions={
            can('reports.export') && (
              <ExportToolbar
                compact
                label="Exporter les journaux"
                buildPayload={() => ({
                  filenameBase: 'ayo-journaux-securite',
                  title: 'Journaux d’activité & d’accès',
                  subtitle: `${domain.activityLogs.length} événement(s)`,
                  columns: [
                    { key: 'date', header: 'Horodatage' },
                    { key: 'action', header: 'Action' },
                    { key: 'acteur', header: 'Auteur' },
                    { key: 'details', header: 'Détails' },
                  ],
                  rows: domain.activityLogs.map((l) => ({
                    date: l.timestamp.slice(0, 16).replace('T', ' '),
                    action: l.action,
                    acteur: `${l.actorName} (${l.actorRole})`,
                    details: l.details,
                  })),
                })}
              />
            )
          }
        />
        <Card>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {domain.activityLogs.map((l) => (
              <div key={l.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-sm text-slate-900 dark:text-white">{l.details}</p>
                  <p className="text-slate-500 mt-0.5">
                    {l.actorName} ({l.actorRole}) ·{' '}
                    <span className="font-mono">
                      {l.entityType} {l.entityId}
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusLabel label={l.action} tone="neutral" />
                  <span className="font-mono text-slate-400">
                    {l.timestamp.slice(0, 16).replace('T', ' ')}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  // Overview + Incidents
  return (
    <div className="space-y-6">
      <PageHeader
        title={view === 'incidents' ? 'Gestion des incidents' : 'Vue globale Sécurité'}
        subtitle="Supervision des présences, restrictions, badges non restitués et traitement des incidents."
        actions={
          <>
            {can('reports.export') && (
              <ExportToolbar
                compact
                label="Exporter incidents"
                buildPayload={() => ({
                  filenameBase: 'ayo-incidents-securite',
                  title: 'Rapport Sécurité & Incidents',
                  subtitle: `${incidents.length} incident(s)`,
                  columns: [
                    { key: 'code', header: 'Code' },
                    { key: 'categorie', header: 'Catégorie' },
                    { key: 'gravite', header: 'Gravité' },
                    { key: 'statut', header: 'Statut' },
                    { key: 'description', header: 'Description' },
                    { key: 'responsable', header: 'Responsable' },
                  ],
                  rows: incidents.map((i) => ({
                    code: i.code,
                    categorie: i.category,
                    gravite: i.severity,
                    statut: i.status,
                    description: i.description,
                    responsable: i.assigneeName,
                  })),
                })}
              />
            )}
            {can('incidents.manage') && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setIncOpen(true)}
              >
                Déclarer un incident
              </Button>
            )}
          </>
        }
      />

      {view === 'overview' && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <Card>
            <p className="text-xs text-slate-500">Visiteurs présents</p>
            <p className="text-2xl font-mono font-bold mt-1">{kpis.currentlyPresent}</p>
          </Card>
          <Card>
            <p className="text-xs text-slate-500">Incidents ouverts</p>
            <p className="text-2xl font-mono font-bold mt-1">{kpis.openSecurityAlerts}</p>
          </Card>
          <Card>
            <p className="text-xs text-slate-500">Visiteurs restreints</p>
            <p className="text-2xl font-mono font-bold mt-1">
              {domain.restrictions.filter((r) => r.active).length}
            </p>
          </Card>
          <Card>
            <p className="text-xs text-slate-500">Visites hors délai</p>
            <p className="text-2xl font-mono font-bold mt-1">{kpis.overdueVisits}</p>
          </Card>
          <Card>
            <p className="text-xs text-slate-500">Badges non restitués</p>
            <p className="text-2xl font-mono font-bold mt-1">{kpis.unreturnedBadges}</p>
          </Card>
        </div>
      )}

      <div className="space-y-4">
        {incidents.map((inc) => {
          const site = domain.sites.find((s) => s.id === inc.siteId);
          const nextStates = INCIDENT_TRANSITIONS[inc.status] || [];
          return (
            <Card key={inc.id} className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-amber-600" />
                    <span className="font-mono text-xs font-bold">{inc.code}</span>
                    <span className="text-xs text-slate-500">· {inc.category}</span>
                  </div>
                  <p className="text-sm font-semibold mt-1">{inc.description}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {site?.name} · Déclaré par {inc.reporterName} · Responsable : {inc.assigneeName}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <StatusLabel
                    label={inc.severity}
                    tone={
                      inc.severity === 'Critical' || inc.severity === 'High'
                        ? 'danger'
                        : inc.severity === 'Medium'
                        ? 'warning'
                        : 'info'
                    }
                  />
                  <StatusLabel
                    label={inc.status}
                    tone={
                      inc.status === 'Resolved' || inc.status === 'Closed'
                        ? 'success'
                        : 'indigo'
                    }
                  />
                </div>
              </div>

              {can('incidents.manage') && nextStates.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-xs text-slate-400">Passer à :</span>
                  {nextStates.map((st: IncidentStatus) => (
                    <Button
                      key={st}
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        transitionIncidentStatus(inc.id, st);
                        pushToast({ type: 'info', title: `Incident ${inc.code} -> ${st}` });
                      }}
                    >
                      {st}
                    </Button>
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <Modal
        open={incOpen}
        onClose={() => setIncOpen(false)}
        title="Déclarer un incident de sécurité"
        footer={
          <>
            <Button variant="outline" onClick={() => setIncOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCreateIncident}>
              Créer l’incident
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Catégorie</label>
              <Select
                value={incCategory}
                onChange={(e) => setIncCategory(e.target.value as IncidentCategory)}
                className={inputClassName}
              >
                <option value="Access Denied">Access Denied</option>
                <option value="Badge Lost">Badge Lost</option>
                <option value="Badge Not Returned">Badge Not Returned</option>
                <option value="Unauthorized Visitor">Unauthorized Visitor</option>
                <option value="Reported Behavior">Reported Behavior</option>
                <option value="Emergency">Emergency</option>
                <option value="Other">Other</option>
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Gravité</label>
              <Select
                value={incSeverity}
                onChange={(e) => setIncSeverity(e.target.value as IncidentSeverity)}
                className={inputClassName}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </Select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Site</label>
            <Select
              value={incSiteId}
              onChange={(e) => setIncSiteId(e.target.value)}
              className={inputClassName}
            >
              {accessibleSites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <label className={labelClassName}>Description *</label>
            <textarea
              rows={3}
              value={incDesc}
              onChange={(e) => setIncDesc(e.target.value)}
              className={inputClassName}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
