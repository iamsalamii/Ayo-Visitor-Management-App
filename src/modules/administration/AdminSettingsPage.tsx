import { useState } from 'react';
import { Plus, RotateCcw } from 'lucide-react';
import { ALL_PERMISSIONS } from '../../core/permissions/permissions';
import { RoleId } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import {
  Button,
  Card,
  PageHeader,
  Select,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function AdminSettingsPage({
  section = 'company',
}: {
  section?:
    | 'company'
    | 'users'
    | 'roles'
    | 'visitor-types'
    | 'visit-purposes'
    | 'statuses'
    | 'workflows'
    | 'localization'
    | 'privacy'
    | 'preferences';
}) {
  const domain = useAppStore((s) => s.domain);
  const theme = useAppStore((s) => s.theme);
  const setTheme = useAppStore((s) => s.setTheme);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const resetDemoData = useAppStore((s) => s.resetDemoData);
  const updateCompanySettings = useAppStore((s) => s.updateCompanySettings);
  const updatePrivacySettings = useAppStore((s) => s.updatePrivacySettings);
  const createVisitorType = useAppStore((s) => s.createVisitorType);
  const updateVisitorType = useAppStore((s) => s.updateVisitorType);
  const createVisitPurpose = useAppStore((s) => s.createVisitPurpose);
  const updateVisitPurpose = useAppStore((s) => s.updateVisitPurpose);
  const updateWorkflow = useAppStore((s) => s.updateWorkflow);
  const toggleRolePermission = useAppStore((s) => s.toggleRolePermission);
  const updateUser = useAppStore((s) => s.updateUser);
  const pushToast = useAppStore((s) => s.pushToast);

  const [selectedRoleId, setSelectedRoleId] = useState<RoleId>('receptionist');
  const [newTypeName, setNewTypeName] = useState('');
  const [newPurposeName, setNewPurposeName] = useState('');

  if (section === 'roles') {
    const activeRole = domain.roles.find((r) => r.id === selectedRoleId) || domain.roles[0];
    return (
      <div className="space-y-6">
        <PageHeader
          title="Rôles & Matrice de Permissions (Simulation)"
          subtitle="Consultez et ajustez les permissions associées à chaque rôle de démonstration."
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-4 space-y-2">
            {domain.roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer ${
                  r.id === activeRole.id
                    ? 'bg-indigo-700 text-white border-indigo-700'
                    : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800'
                }`}
              >
                <p className="text-sm font-bold">{language === 'fr' ? r.name : r.nameEn}</p>
                <p
                  className={`text-xs mt-0.5 ${
                    r.id === activeRole.id ? 'text-indigo-100' : 'text-slate-500'
                  }`}
                >
                  {r.permissions.length} permissions actives
                </p>
              </button>
            ))}
          </Card>

          <Card className="lg:col-span-8 space-y-4">
            <div>
              <h2 className="text-lg font-bold">{activeRole.name}</h2>
              <p className="text-xs text-slate-500">{activeRole.description}</p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {ALL_PERMISSIONS.map((perm) => {
                const checked = activeRole.permissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800 cursor-pointer text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        toggleRolePermission(activeRole.id, perm.key);
                        pushToast({ type: 'info', title: 'Matrice RBAC mise à jour' });
                      }}
                    />
                    <div>
                      <p className="font-semibold text-slate-900 dark:text-white">
                        {language === 'fr' ? perm.labelFr : perm.labelEn}
                      </p>
                      <p className="font-mono text-[11px] text-slate-400">{perm.key}</p>
                    </div>
                  </label>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (section === 'users') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Utilisateurs back-office (Démo)"
          subtitle="Gérez les comptes simulés, leurs rôles et leurs sites autorisés."
        />
        <Card>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {domain.users.map((u) => (
              <div
                key={u.id}
                className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="font-bold text-sm">
                    {u.firstName} {u.lastName}
                  </p>
                  <p className="text-xs text-slate-500">
                    {u.email} · {u.title}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Select
                    aria-label={`Rôle de ${u.firstName}`}
                    value={u.roleId}
                    onChange={(e) => {
                      updateUser(u.id, { roleId: e.target.value as RoleId });
                      pushToast({ type: 'success', title: 'Rôle utilisateur modifié' });
                    }}
                    className="w-48 px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    {domain.roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                  <StatusLabel label={u.active ? 'Actif' : 'Désactivé'} tone={u.active ? 'success' : 'neutral'} />
                </div>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (section === 'visitor-types' || section === 'visit-purposes') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Configuration des référentiels Visiteurs & Motifs"
          subtitle="Paramétrez les catégories, exigences d’approbation et motifs configurables."
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <Card className="space-y-4">
            <h2 className="text-base font-bold">Types de visiteurs</h2>
            <div className="flex gap-2">
              <input
                value={newTypeName}
                onChange={(e) => setNewTypeName(e.target.value)}
                placeholder="Nouvelle catégorie..."
                className={inputClassName}
              />
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  if (!newTypeName.trim()) return;
                  createVisitorType({
                    code: newTypeName.trim().toUpperCase().slice(0, 8),
                    labelFr: newTypeName.trim(),
                    labelEn: newTypeName.trim(),
                    color: 'indigo',
                    requiresApprovalByDefault: false,
                    requiresEscort: false,
                    badgeTemplateId: 'bt-standard',
                    active: true,
                  });
                  setNewTypeName('');
                  pushToast({ type: 'success', title: 'Catégorie ajoutée' });
                }}
              >
                Ajouter
              </Button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {domain.visitorTypes.map((vt) => (
                <div key={vt.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">{vt.labelFr}</p>
                    <p className="font-mono text-slate-400">{vt.code}</p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={vt.requiresApprovalByDefault}
                      onChange={(e) =>
                        updateVisitorType(vt.id, { requiresApprovalByDefault: e.target.checked })
                      }
                    />
                    <span>Approbation auto</span>
                  </label>
                </div>
              ))}
            </div>
          </Card>

          <Card className="space-y-4">
            <h2 className="text-base font-bold">Motifs de visite</h2>
            <div className="flex gap-2">
              <input
                value={newPurposeName}
                onChange={(e) => setNewPurposeName(e.target.value)}
                placeholder="Nouveau motif..."
                className={inputClassName}
              />
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => {
                  if (!newPurposeName.trim()) return;
                  createVisitPurpose({
                    code: newPurposeName.trim().toUpperCase().slice(0, 6),
                    labelFr: newPurposeName.trim(),
                    labelEn: newPurposeName.trim(),
                    defaultDurationMinutes: 60,
                    requiresComplianceSignature: false,
                    active: true,
                  });
                  setNewPurposeName('');
                  pushToast({ type: 'success', title: 'Motif ajouté' });
                }}
              >
                Ajouter
              </Button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {domain.visitPurposes.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-sm">{p.labelFr}</p>
                    <p className="font-mono text-slate-400">
                      {p.code} · {p.defaultDurationMinutes} min
                    </p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={p.active}
                      onChange={(e) => updateVisitPurpose(p.id, { active: e.target.checked })}
                    />
                    <span>Actif</span>
                  </label>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    );
  }

  if (section === 'workflows' || section === 'statuses') {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Workflows & Statuts de visite"
          subtitle="Configurez les règles d’approbation, délais et transitions autorisées."
        />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {domain.workflows.map((wf) => {
            const site = domain.sites.find((s) => s.id === wf.siteId);
            return (
              <Card key={wf.id} className="space-y-3 text-sm">
                <h2 className="text-base font-bold">
                  Workflow : {site ? site.name : 'Politique Globale par Défaut'}
                </h2>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Approbation obligatoire pour visites spontanées</span>
                  <input
                    type="checkbox"
                    checked={wf.requireApprovalForWalkIn}
                    onChange={(e) =>
                      updateWorkflow(wf.id, { requireApprovalForWalkIn: e.target.checked })
                    }
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Approbation requise pour zones restreintes</span>
                  <input
                    type="checkbox"
                    checked={wf.requireManagerApprovalForRestrictedZones}
                    onChange={(e) =>
                      updateWorkflow(wf.id, {
                        requireManagerApprovalForRestrictedZones: e.target.checked,
                      })
                    }
                  />
                </label>
                <label className="flex items-center justify-between py-1 cursor-pointer">
                  <span>Badge obligatoire au check-in</span>
                  <input
                    type="checkbox"
                    checked={wf.requireBadgeForCheckIn}
                    onChange={(e) =>
                      updateWorkflow(wf.id, { requireBadgeForCheckIn: e.target.checked })
                    }
                  />
                </label>
                <div className="grid grid-cols-2 gap-3 pt-2">
                  <div>
                    <label className={labelClassName}>Validité invitation (jours)</label>
                    <input
                      type="number"
                      value={wf.invitationValidityDays}
                      onChange={(e) =>
                        updateWorkflow(wf.id, { invitationValidityDays: Number(e.target.value) })
                      }
                      className={inputClassName}
                    />
                  </div>
                  <div>
                    <label className={labelClassName}>Durée max visite (min)</label>
                    <input
                      type="number"
                      value={wf.maxVisitDurationMinutes}
                      onChange={(e) =>
                        updateWorkflow(wf.id, { maxVisitDurationMinutes: Number(e.target.value) })
                      }
                      className={inputClassName}
                    />
                  </div>
                </div>
              </Card>
            );
          })}
        </div>

        <Card>
          <h2 className="text-base font-bold mb-3">Référentiel des statuts (identifiants techniques verrouillés)</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            {domain.statusConfigs.map((sc) => (
              <div
                key={sc.id}
                className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-slate-500">{sc.id}</span>
                  <StatusLabel label={sc.labelFr} tone="indigo" />
                </div>
                <p className="text-slate-500">{sc.description}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  if (section === 'privacy') {
    const p = domain.privacySettings;
    return (
      <div className="space-y-6 max-w-2xl">
        <PageHeader
          title="Confidentialité & Rétention (Illustratif)"
          subtitle="Paramètres démonstratifs de masquage et conservation locale. Ne constitue pas une conformité réglementaire certifiée."
        />
        <Card className="space-y-4 text-sm">
          <div>
            <label className={labelClassName}>Durée de conservation simulée (jours)</label>
            <input
              type="number"
              value={p.retentionDays}
              onChange={(e) => updatePrivacySettings({ retentionDays: Number(e.target.value) })}
              className={inputClassName}
            />
          </div>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Masquer partiellement les références documentaires</span>
            <input
              type="checkbox"
              checked={p.maskDocumentReferences}
              onChange={(e) =>
                updatePrivacySettings({ maskDocumentReferences: e.target.checked })
              }
            />
          </label>
          <label className="flex items-center justify-between cursor-pointer">
            <span>Exiger le consentement explicite sur borne Kiosk</span>
            <input
              type="checkbox"
              checked={p.requireExplicitGdprConsent}
              onChange={(e) =>
                updatePrivacySettings({ requireExplicitGdprConsent: e.target.checked })
              }
            />
          </label>
        </Card>
      </div>
    );
  }

  if (section === 'localization' || section === 'preferences') {
    return (
      <div className="space-y-6 max-w-2xl">
        <PageHeader
          title="Localisation & Préférences système"
          subtitle="Langue, thème d’interface, format de dates et gestion de l’état local de démonstration."
        />
        <Card className="space-y-4 text-sm">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClassName}>Langue de l’interface</label>
              <Select
                value={language}
                onChange={(e) => setLanguage(e.target.value as 'fr' | 'en')}
                className={inputClassName}
              >
                <option value="fr">Français</option>
                <option value="en">English</option>
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Thème d’affichage</label>
              <Select
                value={theme}
                onChange={(e) => setTheme(e.target.value as 'light' | 'dark')}
                className={inputClassName}
              >
                <option value="light">Light Mode</option>
                <option value="dark">Dark Mode</option>
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Format de date par défaut</label>
              <Select
                value={domain.companySettings.dateFormat}
                onChange={(e) =>
                  updateCompanySettings({
                    dateFormat: e.target.value as 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD',
                  })
                }
                className={inputClassName}
              >
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </Select>
            </div>
            <div>
              <label className={labelClassName}>Fuseau horaire principal</label>
              <input
                value={domain.companySettings.defaultTimezone}
                onChange={(e) => updateCompanySettings({ defaultTimezone: e.target.value })}
                className={`${inputClassName} font-mono`}
              />
            </div>
          </div>

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <span className="text-xs text-slate-500">
              Restaurer les données initiales de démonstration
            </span>
            <Button
              variant="outline"
              icon={<RotateCcw className="w-4 h-4" />}
              onClick={resetDemoData}
            >
              Réinitialiser la démo
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // Default: Company Settings
  const c = domain.companySettings;
  return (
    <div className="space-y-6 max-w-3xl">
      <PageHeader
        title="Paramètres de l’organisation"
        subtitle="Identité de l’entreprise et configuration des champs obligatoires d’enregistrement."
      />
      <Card className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={labelClassName}>Nom commercial</label>
            <input
              value={c.name}
              onChange={(e) => updateCompanySettings({ name: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Raison sociale</label>
            <input
              value={c.legalName}
              onChange={(e) => updateCompanySettings({ legalName: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClassName}>Adresse du siège</label>
            <input
              value={c.address}
              onChange={(e) => updateCompanySettings({ address: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>E-mail accueil</label>
            <input
              value={c.contactEmail}
              onChange={(e) => updateCompanySettings({ contactEmail: e.target.value })}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Téléphone accueil</label>
            <input
              value={c.contactPhone}
              onChange={(e) => updateCompanySettings({ contactPhone: e.target.value })}
              className={inputClassName}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5 text-sm">
          <p className="text-xs font-bold text-slate-500 uppercase">
            Champs obligatoires à la création de visiteur
          </p>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={c.requireVisitorEmail}
              onChange={(e) => updateCompanySettings({ requireVisitorEmail: e.target.checked })}
            />
            <span>E-mail visiteur obligatoire</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={c.requireVisitorPhone}
              onChange={(e) => updateCompanySettings({ requireVisitorPhone: e.target.checked })}
            />
            <span>Téléphone visiteur obligatoire</span>
          </label>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={c.requireVisitorCompany}
              onChange={(e) => updateCompanySettings({ requireVisitorCompany: e.target.checked })}
            />
            <span>Organisation / Société obligatoire</span>
          </label>
        </div>
      </Card>
    </div>
  );
}
