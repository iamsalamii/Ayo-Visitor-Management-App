import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Lock, Plus, RefreshCw, Shield, ShieldAlert, ShieldCheck, Users } from 'lucide-react';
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

type AuthzTab = 'groups' | 'policies' | 'tester' | 'logs';

export function IamAuthorizationPage() {
  const domain = useAppStore((s) => s.domain);
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<AuthzTab>('policies');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [groups, setGroups] = useState<any[]>([]);
  const [policies, setPolicies] = useState<any[]>([]);
  const [decisions, setDecisions] = useState<any[]>([]);

  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [policyModalOpen, setPolicyModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [groupForm, setGroupForm] = useState({ code: '', name: '', description: '' });
  const [policyForm, setPolicyForm] = useState({
    code: '',
    name: '',
    effect: 'Allow',
    priority: 100,
    resourceCode: '*',
    actionCode: '*',
    requiredRoleId: '',
    requiredGroupCode: '',
    allowedSiteId: '',
    maxRiskLevel: '',
    requireBusinessHours: false,
  });

  const [evalForm, setEvalForm] = useState({
    subjectUserId: domain.users[0]?.id || '',
    resourceCode: 'visitors',
    actionCode: 'read',
    siteId: '',
  });
  const [evalResult, setEvalResult] = useState<any | null>(null);

  const isConnected = Boolean(getAccessToken());

  const loadData = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    setError(null);
    try {
      const [g, p, d] = await Promise.all([
        ayoApi.listIamGroups(),
        ayoApi.listIamPolicies(),
        ayoApi.listIamDecisionLogs(),
      ]);
      setGroups(g);
      setPolicies(p);
      setDecisions(d);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement moteur autorisation.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      await ayoApi.createIamGroup(groupForm);
      pushToast({ type: 'success', title: 'Groupe IAM créé' });
      setGroupModalOpen(false);
      setGroupForm({ code: '', name: '', description: '' });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création groupe.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      await ayoApi.createIamPolicy({
        ...policyForm,
        requiredRoleId: policyForm.requiredRoleId || null,
        requiredGroupCode: policyForm.requiredGroupCode || null,
        allowedSiteId: policyForm.allowedSiteId || null,
        maxRiskLevel: policyForm.maxRiskLevel || null,
      });
      pushToast({ type: 'success', title: 'Politique ABAC créée' });
      setPolicyModalOpen(false);
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création politique.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await ayoApi.evaluateIamAccess({
        subjectUserId: evalForm.subjectUserId,
        resourceCode: evalForm.resourceCode.trim() || '*',
        actionCode: evalForm.actionCode.trim() || '*',
        siteId: evalForm.siteId || null,
      });
      setEvalResult(res);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur évaluation politique.');
    }
  };

  if (!isConnected) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Moteur d’Autorisation (RBAC / ABAC)"
          subtitle="Politiques contextuelles deny-by-default, groupes et journal des décisions."
        />
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-amber-500" />}
          title="Connexion backend requise"
          description="Connectez-vous avec un compte réel pour gérer les politiques d'autorisation."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Moteur d’Autorisation (RBAC / ABAC)"
        subtitle="Évaluation temps réel côté serveur (deny-by-default), groupes et politiques contextuelles."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void loadData()}>
              Actualiser
            </Button>
            {tab === 'groups' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setGroupModalOpen(true)}>
                Nouveau groupe
              </Button>
            )}
            {tab === 'policies' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setPolicyModalOpen(true)}>
                Nouvelle politique
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'policies' as const, label: `Politiques (${policies.length})`, icon: Shield },
          { id: 'groups' as const, label: `Groupes (${groups.length})`, icon: Users },
          { id: 'tester' as const, label: 'Testeur de décision', icon: ShieldCheck },
          { id: 'logs' as const, label: `Journal (${decisions.length})`, icon: Lock },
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
          <p className="text-xs text-slate-500">Chargement du moteur d'autorisation...</p>
        </Card>
      )}

      {!loading && tab === 'policies' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {policies.map((p) => (
            <div key={p.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  {p.name} <span className="ml-1.5 font-mono text-[11px] text-slate-400">[{p.code}] v{p.version}</span>
                </p>
                <p className="text-xs text-slate-500">
                  Priorité {p.priority} · Ressource: <code>{p.resourceCode}</code> · Action: <code>{p.actionCode}</code>
                  {p.requiredRoleId ? ` · Rôle: ${p.requiredRoleId}` : ''}
                  {p.requiredGroupCode ? ` · Groupe: ${p.requiredGroupCode}` : ''}
                  {p.allowedSiteId ? ` · Site: ${p.allowedSiteId}` : ''}
                  {p.requireBusinessHours ? ' · Heures ouvrées' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusLabel label={p.effect} tone={p.effect === 'Allow' ? 'success' : 'danger'} />
                <StatusLabel label={p.active ? 'Active' : 'Inactive'} tone={p.active ? 'info' : 'neutral'} />
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={async () => {
                    await ayoApi.toggleIamPolicy(p.id);
                    await loadData();
                  }}
                >
                  {p.active ? 'Désactiver' : 'Activer'}
                </Button>
              </div>
            </div>
          ))}
          {policies.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune politique ABAC configurée (refus par défaut actif).</p>
          )}
        </Card>
      )}

      {!loading && tab === 'groups' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {groups.map((g) => (
            <div key={g.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  {g.name} <span className="ml-1.5 font-mono text-[11px] text-slate-400">[{g.code}]</span>
                </p>
                <p className="text-xs text-slate-500">
                  {g.description || 'Groupe IAM'} · {g.members?.length ?? 0} membre(s) · {g.groupRoles?.length ?? 0} rôle(s)
                </p>
              </div>
              <StatusLabel label={g.active ? 'Actif' : 'Inactif'} tone={g.active ? 'success' : 'neutral'} />
            </div>
          ))}
          {groups.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucun groupe IAM configuré.</p>
          )}
        </Card>
      )}

      {!loading && tab === 'tester' && (
        <Card className="space-y-4">
          <form onSubmit={handleEvaluate} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
            <div>
              <label className={labelClassName}>Sujet (Utilisateur)</label>
              <Select
                value={evalForm.subjectUserId}
                onChange={(e) => setEvalForm((f) => ({ ...f, subjectUserId: e.target.value }))}
              >
                {domain.users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.firstName} {u.lastName} ({u.roleId})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Ressource</label>
              <input
                value={evalForm.resourceCode}
                onChange={(e) => setEvalForm((f) => ({ ...f, resourceCode: e.target.value }))}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Action</label>
              <input
                value={evalForm.actionCode}
                onChange={(e) => setEvalForm((f) => ({ ...f, actionCode: e.target.value }))}
                className={inputClassName}
              />
            </div>
            <Button type="submit" variant="primary" icon={<CheckCircle2 className="w-4 h-4" />}>
              Évaluer la décision
            </Button>
          </form>

          {evalResult && (
            <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 space-y-1">
              <div className="flex items-center gap-2">
                <StatusLabel label={evalResult.decision} tone={evalResult.allowed ? 'success' : 'danger'} />
                <span className="text-sm font-semibold">{evalResult.reason}</span>
              </div>
              <p className="text-xs text-slate-500">
                Rôles effectifs : {(evalResult.effectiveRoles || []).join(', ') || 'Aucun'}
              </p>
            </div>
          )}
        </Card>
      )}

      {!loading && tab === 'logs' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {decisions.map((d) => (
            <div key={d.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
              <div>
                <p className="font-semibold">
                  {d.subjectUserId} → <code>{d.resourceCode}:{d.actionCode}</code>
                </p>
                <p className="text-slate-500">{d.reason}</p>
              </div>
              <StatusLabel label={d.decision} tone={d.decision === 'Allow' ? 'success' : 'danger'} />
            </div>
          ))}
          {decisions.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune décision enregistrée.</p>
          )}
        </Card>
      )}

      <Modal open={groupModalOpen} onClose={() => !submitting && setGroupModalOpen(false)} title="Nouveau groupe IAM">
        <form onSubmit={handleCreateGroup} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div>
            <label className={labelClassName}>Code *</label>
            <input
              required
              value={groupForm.code}
              onChange={(e) => setGroupForm((f) => ({ ...f, code: e.target.value }))}
              placeholder="ex. SEC-OPS"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input
              required
              value={groupForm.name}
              onChange={(e) => setGroupForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Description</label>
            <input
              value={groupForm.description}
              onChange={(e) => setGroupForm((f) => ({ ...f, description: e.target.value }))}
              className={inputClassName}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setGroupModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              Créer le groupe
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={policyModalOpen} onClose={() => !submitting && setPolicyModalOpen(false)} title="Nouvelle politique ABAC">
        <form onSubmit={handleCreatePolicy} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Code *</label>
              <input
                required
                value={policyForm.code}
                onChange={(e) => setPolicyForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="ex. POL-VISITOR-READ"
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Effet</label>
              <Select
                value={policyForm.effect}
                onChange={(e) => setPolicyForm((f) => ({ ...f, effect: e.target.value }))}
              >
                <option value="Allow">Allow</option>
                <option value="Deny">Deny</option>
              </Select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input
              required
              value={policyForm.name}
              onChange={(e) => setPolicyForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClassName}>Ressource</label>
              <input
                value={policyForm.resourceCode}
                onChange={(e) => setPolicyForm((f) => ({ ...f, resourceCode: e.target.value }))}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Action</label>
              <input
                value={policyForm.actionCode}
                onChange={(e) => setPolicyForm((f) => ({ ...f, actionCode: e.target.value }))}
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Priorité</label>
              <input
                type="number"
                value={policyForm.priority}
                onChange={(e) => setPolicyForm((f) => ({ ...f, priority: Number(e.target.value) || 100 }))}
                className={inputClassName}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClassName}>Rôle requis (optionnel)</label>
              <Select
                value={policyForm.requiredRoleId}
                onChange={(e) => setPolicyForm((f) => ({ ...f, requiredRoleId: e.target.value }))}
              >
                <option value="">Tous</option>
                {domain.roles.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Site autorisé (optionnel)</label>
              <Select
                value={policyForm.allowedSiteId}
                onChange={(e) => setPolicyForm((f) => ({ ...f, allowedSiteId: e.target.value }))}
              >
                <option value="">Tous</option>
                {domain.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={policyForm.requireBusinessHours}
              onChange={(e) => setPolicyForm((f) => ({ ...f, requireBusinessHours: e.target.checked }))}
            />
            Restreindre aux heures ouvrées (07h–20h UTC)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setPolicyModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              Créer la politique
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
