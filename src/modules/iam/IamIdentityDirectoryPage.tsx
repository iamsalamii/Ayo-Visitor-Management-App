import { useCallback, useEffect, useState } from 'react';
import { Building2, KeyRound, Plus, RefreshCw, ShieldAlert, UserCheck, Users } from 'lucide-react';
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

type IamTab = 'identities' | 'directory' | 'accounts';

interface IamPerson {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  primaryEmail: string;
  phone: string;
  personType: string;
  status: string;
}

interface IamIdentity {
  id: string;
  personId?: string | null;
  identityType: string;
  identifier: string;
  displayName: string;
  status: string;
  riskLevel: string;
  source: string;
  organizationUnitId?: string | null;
  createdAt: string;
}

interface IamOrgUnit {
  id: string;
  parentUnitId?: string | null;
  code: string;
  name: string;
  unitType: string;
  siteId?: string | null;
  active: boolean;
}

interface IamAccount {
  id: string;
  identityId?: string | null;
  legacyUserId?: string | null;
  username: string;
  accountType: string;
  status: string;
  isPrivileged: boolean;
  isOrphaned: boolean;
  expiresAt?: string | null;
}

export function IamIdentityDirectoryPage({ initialTab = 'identities' }: { initialTab?: IamTab }) {
  const pushToast = useAppStore((s) => s.pushToast);
  const domain = useAppStore((s) => s.domain);

  const [tab, setTab] = useState<IamTab>(initialTab);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [persons, setPersons] = useState<IamPerson[]>([]);
  const [identities, setIdentities] = useState<IamIdentity[]>([]);
  const [units, setUnits] = useState<IamOrgUnit[]>([]);
  const [accounts, setAccounts] = useState<IamAccount[]>([]);

  const [search, setSearch] = useState('');
  const [orphanedOnly, setOrphanedOnly] = useState(false);

  // Modals
  const [createIdentityOpen, setCreateIdentityOpen] = useState(false);
  const [createUnitOpen, setCreateUnitOpen] = useState(false);
  const [createAccountOpen, setCreateAccountOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const [idForm, setIdForm] = useState({
    firstName: '',
    lastName: '',
    identifier: '',
    identityType: 'Human',
    personType: 'Internal',
    riskLevel: 'Low',
    organizationUnitId: '',
  });

  const [unitForm, setUnitForm] = useState({
    code: '',
    name: '',
    unitType: 'Department',
    parentUnitId: '',
    siteId: '',
  });

  const [accForm, setAccForm] = useState({
    identityId: '',
    username: '',
    accountType: 'Workforce',
    isPrivileged: false,
    organizationUnitId: '',
    title: '',
  });

  const isConnected = Boolean(getAccessToken());

  const loadData = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    setError(null);
    try {
      const [p, i, u, a] = await Promise.all([
        ayoApi.listIamPersons(),
        ayoApi.listIamIdentities(),
        ayoApi.listIamDirectoryUnits(),
        ayoApi.listIamAccounts(undefined, orphanedOnly),
      ]);
      setPersons(p);
      setIdentities(i);
      setUnits(u);
      setAccounts(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement du module IAM.');
    } finally {
      setLoading(false);
    }
  }, [orphanedOnly]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCreateIdentity = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      let personId: string | undefined;
      if (idForm.identityType !== 'Service') {
        const person = await ayoApi.createIamPerson({
          firstName: idForm.firstName.trim(),
          lastName: idForm.lastName.trim(),
          primaryEmail: idForm.identifier.trim().toLowerCase(),
          phone: '',
          personType: idForm.personType,
        });
        personId = person.id;
      }
      await ayoApi.createIamIdentity({
        personId: personId ?? null,
        identityType: idForm.identityType,
        identifier: idForm.identifier.trim().toLowerCase(),
        displayName:
          idForm.identityType === 'Service'
            ? idForm.identifier.trim()
            : `${idForm.firstName.trim()} ${idForm.lastName.trim()}`.trim(),
        riskLevel: idForm.riskLevel,
        source: 'Local',
        organizationUnitId: idForm.organizationUnitId || null,
        managerIdentityId: null,
        validFrom: null,
        validUntil: null,
      });
      pushToast({ type: 'success', title: 'Identité IAM créée' });
      setCreateIdentityOpen(false);
      setIdForm({
        firstName: '',
        lastName: '',
        identifier: '',
        identityType: 'Human',
        personType: 'Internal',
        riskLevel: 'Low',
        organizationUnitId: '',
      });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création identité.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      await ayoApi.createIamDirectoryUnit({
        parentUnitId: unitForm.parentUnitId || null,
        code: unitForm.code.trim().toUpperCase(),
        name: unitForm.name.trim(),
        unitType: unitForm.unitType,
        managerIdentityId: null,
        siteId: unitForm.siteId || null,
      });
      pushToast({ type: 'success', title: 'Unité organisationnelle créée' });
      setCreateUnitOpen(false);
      setUnitForm({ code: '', name: '', unitType: 'Department', parentUnitId: '', siteId: '' });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création unité.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalError(null);
    setSubmitting(true);
    try {
      await ayoApi.createIamAccount({
        identityId: accForm.identityId || null,
        username: accForm.username.trim().toLowerCase(),
        accountType: accForm.accountType,
        isPrivileged: accForm.isPrivileged,
        organizationUnitId: accForm.organizationUnitId || null,
        siteId: null,
        title: accForm.title.trim(),
        expiresAt: null,
      });
      pushToast({ type: 'success', title: 'Compte IAM créé' });
      setCreateAccountOpen(false);
      setAccForm({
        identityId: '',
        username: '',
        accountType: 'Workforce',
        isPrivileged: false,
        organizationUnitId: '',
        title: '',
      });
      await loadData();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Erreur création compte.');
    } finally {
      setSubmitting(false);
    }
  };

  const filteredIdentities = identities.filter((i) => {
    if (!search.trim()) return true;
    const s = search.trim().toLowerCase();
    return i.displayName.toLowerCase().includes(s) || i.identifier.toLowerCase().includes(s);
  });

  if (!isConnected) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Identity Core, Directory & Accounts"
          subtitle="Référentiel d'identités unifié, annuaire organisationnel et cycle de vie des comptes."
        />
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-amber-500" />}
          title="Connexion backend requise"
          description="Connectez-vous avec un compte réel pour consulter et administrer le référentiel IAM PostgreSQL."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Identity Core, Directory & Accounts"
        subtitle="Séparation Personne / Identité / Compte, hiérarchie organisationnelle et gestion JML."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void loadData()}>
              Actualiser
            </Button>
            {tab === 'identities' && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setModalError(null);
                  setCreateIdentityOpen(true);
                }}
              >
                Nouvelle identité
              </Button>
            )}
            {tab === 'directory' && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setModalError(null);
                  setCreateUnitOpen(true);
                }}
              >
                Nouvelle unité
              </Button>
            )}
            {tab === 'accounts' && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  setModalError(null);
                  setCreateAccountOpen(true);
                }}
              >
                Nouveau compte
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      {/* KPI summary */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Card className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300">
            <Users className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Identités / Personnes</p>
            <p className="text-lg font-bold">
              {identities.length} <span className="text-xs font-normal text-slate-400">({persons.length} pers.)</span>
            </p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Unités organisationnelles</p>
            <p className="text-lg font-bold">{units.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs text-slate-500">Comptes ({accounts.filter((a) => a.isOrphaned).length} orphelins)</p>
            <p className="text-lg font-bold">{accounts.length}</p>
          </div>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'identities' as const, label: 'Identités & Personnes', icon: UserCheck },
          { id: 'directory' as const, label: 'Annuaire Organisationnel', icon: Building2 },
          { id: 'accounts' as const, label: 'Comptes & Cycle de vie', icon: KeyRound },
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
          <p className="text-xs text-slate-500">Chargement du référentiel IAM...</p>
        </Card>
      )}

      {!loading && tab === 'identities' && (
        <Card className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-3 justify-between">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher une identité par nom ou identifiant..."
              className={`${inputClassName} max-w-md`}
            />
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredIdentities.map((idn) => (
              <div key={idn.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">
                    {idn.displayName}{' '}
                    <span className="ml-1.5 text-[11px] font-mono text-slate-400">({idn.identityType})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    {idn.identifier} · Source: {idn.source} · Risque: {idn.riskLevel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusLabel
                    label={idn.status}
                    tone={idn.status === 'Active' ? 'success' : idn.status === 'Suspended' ? 'warning' : 'danger'}
                  />
                  {idn.status === 'Active' ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.transitionIamIdentityStatus(idn.id, 'Suspended', 'Suspension manuelle IAM');
                        pushToast({ type: 'info', title: 'Identité suspendue' });
                        await loadData();
                      }}
                    >
                      Suspendre
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        await ayoApi.transitionIamIdentityStatus(idn.id, 'Active', 'Réactivation manuelle IAM');
                        pushToast({ type: 'success', title: 'Identité réactivée' });
                        await loadData();
                      }}
                    >
                      Réactiver
                    </Button>
                  )}
                </div>
              </div>
            ))}
            {filteredIdentities.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">Aucune identité trouvée.</p>
            )}
          </div>
        </Card>
      )}

      {!loading && tab === 'directory' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {units.map((u) => {
            const parent = units.find((p) => p.id === u.parentUnitId);
            return (
              <div key={u.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-bold text-sm">
                    {u.name} <span className="ml-1.5 font-mono text-[11px] text-slate-400">[{u.code}]</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Type: {u.unitType}
                    {parent ? ` · Parent: ${parent.name}` : ''}
                  </p>
                </div>
                <StatusLabel label={u.active ? 'Actif' : 'Inactif'} tone={u.active ? 'success' : 'neutral'} />
              </div>
            );
          })}
          {units.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune unité organisationnelle configurée.</p>
          )}
        </Card>
      )}

      {!loading && tab === 'accounts' && (
        <Card className="space-y-4">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={orphanedOnly}
              onChange={(e) => setOrphanedOnly(e.target.checked)}
            />
            Afficher uniquement les comptes orphelins (sans identité liée)
          </label>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {accounts.map((acc) => {
              const linked = identities.find((i) => i.id === acc.identityId);
              return (
                <div key={acc.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-sm">
                      {acc.username}
                      {acc.isPrivileged && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300">
                          Privilégié
                        </span>
                      )}
                      {acc.isOrphaned && (
                        <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
                          Orphelin
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      Type: {acc.accountType} · Identité: {linked ? linked.displayName : 'Non rattachée'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusLabel
                      label={acc.status}
                      tone={acc.status === 'Active' ? 'success' : acc.status === 'Suspended' ? 'warning' : 'danger'}
                    />
                    {acc.status === 'Active' ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await ayoApi.transitionIamAccountStatus(acc.id, 'Suspended', 'Suspension compte IAM');
                          pushToast({ type: 'info', title: 'Compte suspendu' });
                          await loadData();
                        }}
                      >
                        Suspendre
                      </Button>
                    ) : (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          await ayoApi.transitionIamAccountStatus(acc.id, 'Active', 'Activation compte IAM');
                          pushToast({ type: 'success', title: 'Compte activé' });
                          await loadData();
                        }}
                      >
                        Activer
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
            {accounts.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">Aucun compte trouvé.</p>
            )}
          </div>
        </Card>
      )}

      {/* Modal: Create Identity */}
      <Modal
        open={createIdentityOpen}
        onClose={() => !submitting && setCreateIdentityOpen(false)}
        title="Nouvelle identité IAM"
        subtitle="Créez une identité humaine, externe, temporaire ou de service."
      >
        <form onSubmit={handleCreateIdentity} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Type d’identité</label>
              <Select
                value={idForm.identityType}
                onChange={(e) => setIdForm((f) => ({ ...f, identityType: e.target.value }))}
              >
                <option value="Human">Humaine (Human)</option>
                <option value="External">Externe (External)</option>
                <option value="Temporary">Temporaire (Temporary)</option>
                <option value="Service">Compte de service (Service)</option>
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Niveau de risque</label>
              <Select
                value={idForm.riskLevel}
                onChange={(e) => setIdForm((f) => ({ ...f, riskLevel: e.target.value }))}
              >
                <option value="Low">Faible (Low)</option>
                <option value="Medium">Moyen (Medium)</option>
                <option value="High">Élevé (High)</option>
                <option value="Critical">Critique (Critical)</option>
              </Select>
            </div>
          </div>
          {idForm.identityType !== 'Service' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClassName}>Prénom *</label>
                <input
                  required
                  value={idForm.firstName}
                  onChange={(e) => setIdForm((f) => ({ ...f, firstName: e.target.value }))}
                  className={inputClassName}
                />
              </div>
              <div>
                <label className={labelClassName}>Nom *</label>
                <input
                  required
                  value={idForm.lastName}
                  onChange={(e) => setIdForm((f) => ({ ...f, lastName: e.target.value }))}
                  className={inputClassName}
                />
              </div>
            </div>
          )}
          <div>
            <label className={labelClassName}>Identifiant unique (e-mail ou URN service) *</label>
            <input
              required
              value={idForm.identifier}
              onChange={(e) => setIdForm((f) => ({ ...f, identifier: e.target.value }))}
              placeholder="ex. alice.dupont@vespera.io ou svc-sync-hr"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Unité organisationnelle</label>
            <Select
              value={idForm.organizationUnitId}
              onChange={(e) => setIdForm((f) => ({ ...f, organizationUnitId: e.target.value }))}
            >
              <option value="">Aucune</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.unitType})
                </option>
              ))}
            </Select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCreateIdentityOpen(false)} disabled={submitting}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Création...' : 'Créer l’identité'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create Organization Unit */}
      <Modal
        open={createUnitOpen}
        onClose={() => !submitting && setCreateUnitOpen(false)}
        title="Nouvelle unité organisationnelle"
      >
        <form onSubmit={handleCreateUnit} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Code *</label>
              <input
                required
                value={unitForm.code}
                onChange={(e) => setUnitForm((f) => ({ ...f, code: e.target.value }))}
                placeholder="ex. BU-CYBER"
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Type</label>
              <Select
                value={unitForm.unitType}
                onChange={(e) => setUnitForm((f) => ({ ...f, unitType: e.target.value }))}
              >
                <option value="LegalEntity">Entité juridique</option>
                <option value="BusinessUnit">Business Unit</option>
                <option value="Department">Département</option>
                <option value="Team">Équipe</option>
              </Select>
            </div>
          </div>
          <div>
            <label className={labelClassName}>Nom *</label>
            <input
              required
              value={unitForm.name}
              onChange={(e) => setUnitForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClassName}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Unité parente</label>
              <Select
                value={unitForm.parentUnitId}
                onChange={(e) => setUnitForm((f) => ({ ...f, parentUnitId: e.target.value }))}
              >
                <option value="">Racine</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Site associé</label>
              <Select
                value={unitForm.siteId}
                onChange={(e) => setUnitForm((f) => ({ ...f, siteId: e.target.value }))}
              >
                <option value="">Aucun</option>
                {domain.sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCreateUnitOpen(false)} disabled={submitting}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Création...' : 'Créer l’unité'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Create Account */}
      <Modal
        open={createAccountOpen}
        onClose={() => !submitting && setCreateAccountOpen(false)}
        title="Nouveau compte IAM"
      >
        <form onSubmit={handleCreateAccount} className="space-y-4">
          {modalError && <ErrorBanner message={modalError} />}
          <div>
            <label className={labelClassName}>Identité rattachée (laisser vide = compte orphelin)</label>
            <Select
              value={accForm.identityId}
              onChange={(e) => setAccForm((f) => ({ ...f, identityId: e.target.value }))}
            >
              <option value="">Aucune (Compte orphelin)</option>
              {identities.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.displayName} ({i.identifier})
                </option>
              ))}
            </Select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Username / Login *</label>
              <input
                required
                value={accForm.username}
                onChange={(e) => setAccForm((f) => ({ ...f, username: e.target.value }))}
                placeholder="ex. alice.dupont"
                className={inputClassName}
              />
            </div>
            <div>
              <label className={labelClassName}>Type de compte</label>
              <Select
                value={accForm.accountType}
                onChange={(e) => setAccForm((f) => ({ ...f, accountType: e.target.value }))}
              >
                <option value="Workforce">Workforce</option>
                <option value="Privileged">Privileged</option>
                <option value="Service">Service</option>
                <option value="External">External</option>
                <option value="Temporary">Temporary</option>
              </Select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={accForm.isPrivileged}
              onChange={(e) => setAccForm((f) => ({ ...f, isPrivileged: e.target.checked }))}
            />
            Compte privilégié (suivi renforcé)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setCreateAccountOpen(false)} disabled={submitting}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={submitting}>
              {submitting ? 'Création...' : 'Créer le compte'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
