import { useCallback, useEffect, useState } from 'react';
import { DoorOpen, KeyRound, Plus, RefreshCw, ServerCog, ShieldAlert } from 'lucide-react';
import { ayoApi, getAccessToken } from '../../services/api/apiClient';
import { useAppStore } from '../../core/state/useAppStore';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

type TabMode = 'scim' | 'physical';

export function IamProvisioningAndPhysicalPage() {
  const domain = useAppStore((s) => s.domain);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<TabMode>('scim');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [tokens, setTokens] = useState<any[]>([]);
  const [connectors, setConnectors] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);

  const [points, setPoints] = useState<any[]>([]);
  const [grants, setGrants] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);

  const [tokenModal, setTokenModal] = useState(false);
  const [tokenName, setTokenName] = useState('');
  const [apModal, setApModal] = useState(false);
  const [apForm, setApForm] = useState({
    siteId: domain.sites[0]?.id || '',
    zoneId: domain.zones[0]?.id || '',
    code: '',
    name: '',
    controllerType: 'Virtual',
  });

  const isConnected = Boolean(getAccessToken());

  const loadData = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    setError(null);
    try {
      const [t, c, j, p, g, e] = await Promise.all([
        ayoApi.listScimTokens().catch(() => []),
        ayoApi.listConnectors().catch(() => []),
        ayoApi.listProvisioningJobs().catch(() => []),
        ayoApi.listAccessPoints().catch(() => []),
        ayoApi.listPhysicalGrants().catch(() => []),
        ayoApi.listPhysicalEvents().catch(() => []),
      ]);
      setTokens(t);
      setConnectors(c);
      setJobs(j);
      setPoints(p);
      setGrants(g);
      setEvents(e);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement Provisionnement & Accès Physiques.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await ayoApi.createScimToken(tokenName);
      setNewRawToken(res.rawToken);
      setTokenModal(false);
      setTokenName('');
      pushToast({ type: 'success', title: 'Token SCIM 2.0 généré' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création token SCIM.');
    }
  };

  const handleCreateAp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await ayoApi.createAccessPoint(apForm);
      setApModal(false);
      setApForm({ siteId: domain.sites[0]?.id || '', zoneId: domain.zones[0]?.id || '', code: '', name: '', controllerType: 'Virtual' });
      pushToast({ type: 'success', title: 'Point d’accès créé' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création point d’accès.');
    }
  };

  if (!isConnected) {
    return (
      <div className="space-y-6">
        <PageHeader title="Provisionnement SCIM 2.0 & Accès Physiques" />
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-amber-500" />}
          title="Connexion backend requise"
          description="Connectez-vous pour gérer les tokens SCIM 2.0, connecteurs et points d’accès physiques."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Provisionnement SCIM 2.0 & Accès Physiques"
        subtitle="Endpoints SCIM RFC 7643/7644 (/scim/v2/Users), jobs idempotents et unification des accès physiques."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void loadData()}>
              Actualiser
            </Button>
            {tab === 'scim' ? (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setTokenModal(true)}>
                Nouveau token SCIM
              </Button>
            ) : (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setApModal(true)}>
                Nouveau point d’accès
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      {newRawToken && (
        <Card className="border-amber-300 dark:border-amber-800 space-y-1">
          <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
            Token SCIM 2.0 généré (affiché une seule fois) :
          </p>
          <code className="block p-2 rounded bg-slate-100 dark:bg-slate-800 text-xs font-mono break-all">
            {newRawToken}
          </code>
        </Card>
      )}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'scim' as const, label: `SCIM 2.0 & Connecteurs (${tokens.length})`, icon: ServerCog },
          { id: 'physical' as const, label: `Accès Physiques (${points.length} portes)`, icon: DoorOpen },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-700 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading && (
        <Card>
          <p className="text-xs text-slate-500">Chargement...</p>
        </Card>
      )}

      {!loading && tab === 'scim' && (
        <div className="space-y-4">
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2 flex items-center gap-2">
              <KeyRound className="w-4 h-4" /> Tokens Bearer SCIM 2.0 (<code>/scim/v2/Users</code>)
            </h3>
            {tokens.map((t) => (
              <div key={t.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold">{t.name}</p>
                  <p className="font-mono text-slate-400">{t.prefix}...</p>
                </div>
                <StatusLabel label={t.active ? 'Actif' : 'Révoqué'} tone={t.active ? 'success' : 'danger'} />
              </div>
            ))}
            {tokens.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun token SCIM généré.</p>}
          </Card>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">Connecteurs ({connectors.length})</h3>
            {connectors.map((c) => (
              <div key={c.id} className="py-2 flex items-center justify-between text-xs gap-2">
                <span>
                  <strong>{c.name}</strong> [{c.connectorType}] · <code className="text-slate-400">{c.endpointUrl}</code>
                </span>
                <div className="flex items-center gap-2">
                  <StatusLabel label={c.lastTestStatus || c.status} tone={c.lastTestStatus === 'Connected' ? 'success' : 'info'} />
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      const res = await ayoApi.testConnector(c.id);
                      pushToast({ type: res.status === 'Connected' ? 'success' : 'info', title: `Test connecteur : ${res.status}` });
                      await loadData();
                    }}
                  >
                    Tester
                  </Button>
                </div>
              </div>
            ))}
            {connectors.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun connecteur configuré.</p>}
          </Card>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">Jobs de provisionnement ({jobs.length})</h3>
            {jobs.map((j) => (
              <div key={j.id} className="py-2 flex items-center justify-between text-xs gap-2">
                <span>
                  {j.operation} → <strong>{j.targetIdentifier}</strong> (tentatives: {j.attempts}/{j.maxRetries ?? 3}, clé: <code>{j.idempotencyKey}</code>)
                </span>
                <div className="flex items-center gap-2">
                  <StatusLabel label={j.status} tone={j.status === 'Succeeded' ? 'success' : 'warning'} />
                  {j.status === 'Failed' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.retryProvisioningJob(j.id);
                        pushToast({ type: 'info', title: 'Job relancé' });
                        await loadData();
                      }}
                    >
                      Relancer
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {jobs.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun job de provisionnement exécuté.</p>}
          </Card>
        </div>
      )}

      {!loading && tab === 'physical' && (
        <div className="space-y-4">
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">Points d’accès physiques ({points.length})</h3>
            {points.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-bold">
                    {p.name} <span className="font-mono text-slate-400">[{p.code}]</span>
                  </p>
                  <p className="text-slate-500">
                    Site: {p.siteId} · Zone: {p.zoneId} · Contrôleur: {p.controllerType}
                  </p>
                </div>
                <StatusLabel label={p.status} tone={p.status === 'Online' ? 'success' : 'warning'} />
              </div>
            ))}
            {points.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun point d’accès configuré.</p>}
          </Card>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">
              Droits d’accès physiques ({grants.length})
            </h3>
            {grants.map((g) => (
              <div key={g.id} className="py-2 flex items-center justify-between text-xs gap-2">
                <span>
                  Identité <code>{g.identityId}</code> → Point <code>{g.accessPointId}</code> ({g.grantType})
                  {g.allowedDaysCsv ? ` · Jours: ${g.allowedDaysCsv}` : ''}
                  {g.startHourUtc != null && g.endHourUtc != null ? ` · ${g.startHourUtc}h-${g.endHourUtc}h UTC` : ''}
                </span>
                <div className="flex items-center gap-2">
                  <StatusLabel label={g.status} tone={g.status === 'Active' ? 'success' : 'danger'} />
                  {g.status === 'Active' && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.revokePhysicalGrant(g.id);
                        pushToast({ type: 'info', title: 'Droit physique révoqué' });
                        await loadData();
                      }}
                    >
                      Révoquer
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {grants.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun droit d’accès physique configuré.</p>}
          </Card>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">
              Événements d’accès physiques ({events.length})
            </h3>
            {events.map((ev) => (
              <div key={ev.id} className="py-2 flex items-center justify-between text-xs">
                <span>
                  Point <code>{ev.accessPointId}</code> · Identité <code>{ev.identityId || 'Inconnue'}</code> — {ev.reason}
                </span>
                <StatusLabel label={ev.result} tone={ev.result === 'Granted' ? 'success' : 'danger'} />
              </div>
            ))}
            {events.length === 0 && <p className="py-4 text-xs text-slate-500">Aucun événement d’accès physique enregistré.</p>}
          </Card>
        </div>
      )}

      <Modal open={tokenModal} onClose={() => setTokenModal(false)} title="Générer un token SCIM 2.0">
        <form onSubmit={handleCreateToken} className="space-y-4">
          <div>
            <label className={labelClassName}>Nom de l’intégration *</label>
            <input required value={tokenName} onChange={(e) => setTokenName(e.target.value)} placeholder="ex. Microsoft Entra ID SCIM" className={inputClassName} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setTokenModal(false)}>Annuler</Button>
            <Button type="submit" variant="primary">Générer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={apModal} onClose={() => setApModal(false)} title="Nouveau point d’accès physique">
        <form onSubmit={handleCreateAp} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Code *</label>
              <input required value={apForm.code} onChange={(e) => setApForm((f) => ({ ...f, code: e.target.value }))} placeholder="ex. DOOR-HQ-01" className={inputClassName} />
            </div>
            <div>
              <label className={labelClassName}>Contrôleur</label>
              <Select value={apForm.controllerType} onChange={(e) => setApForm((f) => ({ ...f, controllerType: e.target.value }))}>
                <option value="Virtual">Virtuel (Simulation)</option>
                <option value="OSDP">OSDP</option>
                <option value="Wiegand">Wiegand</option>
                <option value="MQTT">MQTT</option>
              </Select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input required value={apForm.name} onChange={(e) => setApForm((f) => ({ ...f, name: e.target.value }))} placeholder="ex. Portique Atrium Principal" className={inputClassName} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Site</label>
              <Select value={apForm.siteId} onChange={(e) => setApForm((f) => ({ ...f, siteId: e.target.value }))}>
                {domain.sites.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Zone</label>
              <Select value={apForm.zoneId} onChange={(e) => setApForm((f) => ({ ...f, zoneId: e.target.value }))}>
                {domain.zones.map((z) => (
                  <option key={z.id} value={z.id}>{z.name}</option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setApModal(false)}>Annuler</Button>
            <Button type="submit" variant="primary">Créer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
