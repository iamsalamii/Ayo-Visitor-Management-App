import { useCallback, useEffect, useState } from 'react';
import { AppWindow, CheckSquare, Plus, RefreshCw, ShieldAlert, ShieldCheck } from 'lucide-react';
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

type GovTab = 'apps' | 'requests' | 'campaigns';

export function IamAppsAndGovernancePage() {
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<GovTab>('apps');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [apps, setApps] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [sodList, setSodList] = useState<any[]>([]);
  const [identities, setIdentities] = useState<any[]>([]);

  const [appModalOpen, setAppModalOpen] = useState(false);
  const [reqModalOpen, setReqModalOpen] = useState(false);
  const [campModalOpen, setCampModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [appForm, setAppForm] = useState({ code: '', name: '', appType: 'Internal', criticality: 'Medium' });
  const [reqForm, setReqForm] = useState({ targetIdentityId: '', applicationId: '', entitlementId: '', justification: '' });
  const [campName, setCampName] = useState('');

  const isConnected = Boolean(getAccessToken());

  const loadData = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    setError(null);
    try {
      const [a, r, c, s, i] = await Promise.all([
        ayoApi.listIamApplications(),
        ayoApi.listIamAccessRequests().catch(() => []),
        ayoApi.listIamCampaigns().catch(() => []),
        ayoApi.listIamSoD().catch(() => []),
        ayoApi.listIamIdentities().catch(() => []),
      ]);
      setApps(a);
      setRequests(r);
      setCampaigns(c);
      setSodList(s);
      setIdentities(i);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement Applications & Gouvernance.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      const created = await ayoApi.createIamApplication(appForm);
      await ayoApi.addIamEntitlement(created.id, {
        code: 'USER',
        name: 'Accès Standard',
        description: 'Accès standard utilisateur',
        isPrivileged: false,
        requiresApproval: true,
      });
      pushToast({ type: 'success', title: 'Application ajoutée au catalogue' });
      setAppModalOpen(false);
      setAppForm({ code: '', name: '', appType: 'Internal', criticality: 'Medium' });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reqForm.targetIdentityId || !reqForm.applicationId || !reqForm.entitlementId) {
      setModalError('Sélectionnez l’identité, l’application et l’entitlement.');
      return;
    }
    setModalError(null);
    setSubmitting(true);
    try {
      await ayoApi.createIamAccessRequest({
        targetIdentityId: reqForm.targetIdentityId,
        applicationId: reqForm.applicationId,
        entitlementId: reqForm.entitlementId,
        justification: reqForm.justification,
        expiresAt: null,
      });
      pushToast({ type: 'success', title: 'Demande d’accès soumise' });
      setReqModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur demande d’accès.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      const due = new Date(Date.now() + 14 * 86400 * 1000).toISOString();
      await ayoApi.createIamCampaign({ name: campName, dueDate: due });
      pushToast({ type: 'success', title: 'Campagne de recertification lancée' });
      setCampModalOpen(false);
      setCampName('');
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création campagne.');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedApp = apps.find((a) => a.id === reqForm.applicationId);

  if (!isConnected) {
    return (
      <div className="space-y-6">
        <PageHeader title="Applications & Gouvernance (IGA / SoD)" />
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-amber-500" />}
          title="Connexion backend requise"
          description="Connectez-vous pour gérer le catalogue applicatif, les demandes d’accès, les règles SoD et les campagnes de certification."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Applications & Gouvernance (IGA / SoD)"
        subtitle="Catalogue d’applications protégées, approbations multi-niveaux, séparation des tâches (SoD) et recertification."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void loadData()}>
              Actualiser
            </Button>
            {tab === 'apps' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setAppModalOpen(true)}>
                Nouvelle application
              </Button>
            )}
            {tab === 'requests' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setReqModalOpen(true)}>
                Demander un accès
              </Button>
            )}
            {tab === 'campaigns' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setCampModalOpen(true)}>
                Lancer une campagne
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'apps' as const, label: `Applications (${apps.length})`, icon: AppWindow },
          { id: 'requests' as const, label: `Demandes IGA (${requests.length})`, icon: CheckSquare },
          { id: 'campaigns' as const, label: `Certifications (${campaigns.length}) & SoD (${sodList.length})`, icon: ShieldCheck },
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

      {!loading && tab === 'apps' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {apps.map((app) => (
            <div key={app.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  {app.name} <span className="ml-1.5 font-mono text-[11px] text-slate-400">[{app.code}]</span>
                </p>
                <p className="text-xs text-slate-500">
                  Type: {app.appType} · Criticité: {app.criticality} · {app.entitlements?.length ?? 0} entitlement(s)
                </p>
              </div>
              <StatusLabel label={app.status} tone={app.status === 'Active' ? 'success' : 'neutral'} />
            </div>
          ))}
          {apps.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune application enregistrée.</p>
          )}
        </Card>
      )}

      {!loading && tab === 'requests' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {requests.map((r) => (
            <div key={r.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  Demande {r.id} <span className="text-xs font-normal text-slate-500">(Étape {r.currentStep}/{r.totalSteps})</span>
                </p>
                <p className="text-xs text-slate-500">
                  Cible: {r.targetIdentityId} · Justification: {r.justification}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusLabel
                  label={r.status}
                  tone={r.status === 'Approved' ? 'success' : r.status === 'Pending' ? 'warning' : 'danger'}
                />
                {r.status === 'Pending' && (
                  <>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.decideIamAccessRequest(r.id, 'Approved', 'Approuvé IGA');
                        pushToast({ type: 'success', title: 'Étape approuvée' });
                        await loadData();
                      }}
                    >
                      Approuver
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.decideIamAccessRequest(r.id, 'Rejected', 'Refusé IGA');
                        pushToast({ type: 'info', title: 'Demande refusée' });
                        await loadData();
                      }}
                    >
                      Refuser
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.cancelIamAccessRequest(r.id);
                        pushToast({ type: 'info', title: 'Demande annulée' });
                        await loadData();
                      }}
                    >
                      Annuler
                    </Button>
                  </>
                )}
              </div>
            </div>
          ))}
          {requests.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune demande d’accès.</p>
          )}
        </Card>
      )}

      {!loading && tab === 'campaigns' && (
        <div className="space-y-4">
          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">Campagnes de certification</h3>
            {campaigns.map((c) => (
              <div key={c.id} className="py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <p className="font-bold text-sm">{c.name}</p>
                  <div className="flex items-center gap-2">
                    <StatusLabel label={`${c.items?.length ?? 0} élément(s)`} tone="info" />
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.escalateIamCampaign(c.id);
                        pushToast({ type: 'info', title: 'Escalade de campagne enregistrée' });
                      }}
                    >
                      Escalader
                    </Button>
                  </div>
                </div>
                {(c.items || []).map((item: any) => (
                  <div key={item.id} className="pl-3 flex items-center justify-between text-xs border-l-2 border-slate-200 dark:border-slate-700">
                    <span>
                      Identité: <code>{item.identityId}</code> · Entitlement: <code>{item.entitlementId}</code>
                    </span>
                    <div className="flex items-center gap-2">
                      <StatusLabel label={item.decision} tone={item.decision === 'Certified' ? 'success' : item.decision === 'Revoked' ? 'danger' : 'warning'} />
                      {item.decision === 'Pending' && (
                        <>
                          <Button variant="ghost" size="sm" onClick={async () => { await ayoApi.decideIamReviewItem(item.id, 'Certified'); await loadData(); }}>
                            Certifier
                          </Button>
                          <Button variant="ghost" size="sm" onClick={async () => { await ayoApi.decideIamReviewItem(item.id, 'Revoked'); await loadData(); }}>
                            Révoquer
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {campaigns.length === 0 && (
              <p className="py-4 text-xs text-slate-500">Aucune campagne de recertification active.</p>
            )}
          </Card>

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            <h3 className="text-sm font-bold pb-2">Contraintes SoD (Separation of Duties)</h3>
            {sodList.map((s) => (
              <div key={s.id} className="py-2 flex items-center justify-between text-xs">
                <span>
                  <strong>{s.name}</strong> [{s.code}]
                </span>
                <StatusLabel label={s.severity} tone={s.severity === 'Blocking' ? 'danger' : 'warning'} />
              </div>
            ))}
            {sodList.length === 0 && (
              <p className="py-4 text-xs text-slate-500">Aucune contrainte SoD configurée.</p>
            )}
          </Card>
        </div>
      )}

      <Modal open={appModalOpen} onClose={() => setAppModalOpen(false)} title="Nouvelle application protégée">
        <form onSubmit={handleCreateApp} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Code *</label>
              <input required value={appForm.code} onChange={(e) => setAppForm((f) => ({ ...f, code: e.target.value }))} placeholder="ex. SAP-FIN" className={inputClassName} />
            </div>
            <div>
              <label className={labelClassName}>Type</label>
              <Select value={appForm.appType} onChange={(e) => setAppForm((f) => ({ ...f, appType: e.target.value }))}>
                <option value="Internal">Interne</option>
                <option value="OIDC">OIDC</option>
                <option value="SAML">SAML</option>
                <option value="SaaS">SaaS</option>
              </Select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input required value={appForm.name} onChange={(e) => setAppForm((f) => ({ ...f, name: e.target.value }))} className={inputClassName} />
          </div>
          <div>
            <label className={labelClassName}>Criticité</label>
            <Select value={appForm.criticality} onChange={(e) => setAppForm((f) => ({ ...f, criticality: e.target.value }))}>
              <option value="Low">Faible</option>
              <option value="Medium">Moyenne</option>
              <option value="High">Élevée (2 niveaux d’approbation)</option>
              <option value="Critical">Critique (2 niveaux d’approbation)</option>
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setAppModalOpen(false)}>Annuler</Button>
            <Button type="submit" variant="primary" disabled={submitting}>Créer</Button>
          </div>
        </form>
      </Modal>

      <Modal open={reqModalOpen} onClose={() => setReqModalOpen(false)} title="Nouvelle demande d’accès IGA">
        <form onSubmit={handleCreateRequest} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div>
            <label className={labelClassName}>Identité bénéficiaire *</label>
            <Select value={reqForm.targetIdentityId} onChange={(e) => setReqForm((f) => ({ ...f, targetIdentityId: e.target.value }))}>
              <option value="">Sélectionner...</option>
              {identities.map((i) => (
                <option key={i.id} value={i.id}>{i.displayName} ({i.identifier})</option>
              ))}
            </Select>
          </div>
          <div>
            <label className={labelClassName}>Application *</label>
            <Select value={reqForm.applicationId} onChange={(e) => setReqForm((f) => ({ ...f, applicationId: e.target.value, entitlementId: '' }))}>
              <option value="">Sélectionner...</option>
              {apps.map((a) => (
                <option key={a.id} value={a.id}>{a.name} ({a.criticality})</option>
              ))}
            </Select>
          </div>
          <div>
            <label className={labelClassName}>Entitlement *</label>
            <Select value={reqForm.entitlementId} onChange={(e) => setReqForm((f) => ({ ...f, entitlementId: e.target.value }))}>
              <option value="">Sélectionner...</option>
              {(selectedApp?.entitlements || []).map((ent: any) => (
                <option key={ent.id} value={ent.id}>{ent.name} [{ent.code}]</option>
              ))}
            </Select>
          </div>
          <div>
            <label className={labelClassName}>Justification obligatoire *</label>
            <input required value={reqForm.justification} onChange={(e) => setReqForm((f) => ({ ...f, justification: e.target.value }))} className={inputClassName} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setReqModalOpen(false)}>Annuler</Button>
            <Button type="submit" variant="primary" disabled={submitting}>Soumettre</Button>
          </div>
        </form>
      </Modal>

      <Modal open={campModalOpen} onClose={() => setCampModalOpen(false)} title="Lancer une campagne de certification">
        <form onSubmit={handleCreateCampaign} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div>
            <label className={labelClassName}>Nom de la campagne *</label>
            <input required value={campName} onChange={(e) => setCampName(e.target.value)} placeholder="ex. Revue Q4 Accès Critiques" className={inputClassName} />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCampModalOpen(false)}>Annuler</Button>
            <Button type="submit" variant="primary" disabled={submitting}>Lancer</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
