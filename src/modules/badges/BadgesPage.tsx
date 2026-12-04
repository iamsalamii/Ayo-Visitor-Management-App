import { useMemo, useState } from 'react';
import { Award, Plus, Printer } from 'lucide-react';
import { Badge, BadgeStatus } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { BadgeCardPrint } from '../../shared/components/BadgeCardPrint';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
import {
  Button,
  Card,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  getBadgeStatusTone,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function BadgesPage({
  view = 'inventory',
}: {
  view?: 'inventory' | 'assignment' | 'templates' | 'lost';
}) {
  const { can, accessibleSites } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const createBadge = useAppStore((s) => s.createBadge);
  const updateBadgeStatus = useAppStore((s) => s.updateBadgeStatus);
  const updateBadgeTemplate = useAppStore((s) => s.updateBadgeTemplate);
  const pushToast = useAppStore((s) => s.pushToast);

  const [createOpen, setCreateOpen] = useState(false);
  const [badgeNumber, setBadgeNumber] = useState('');
  const [badgeSiteId, setBadgeSiteId] = useState(
    accessibleSites[0]?.id || domain.sites[0]?.id || ''
  );
  const [badgeTplId, setBadgeTplId] = useState(domain.badgeTemplates[0]?.id || '');
  const [previewBadge, setPreviewBadge] = useState<Badge | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState(domain.badgeTemplates[0]?.id || '');

  const badges = useMemo(() => {
    return domain.badges.filter((b) => {
      if (activeSiteId !== 'all' && b.siteId !== activeSiteId) return false;
      if (view === 'assignment') return b.status === 'Assigned';
      if (view === 'lost') return b.status === 'Lost' || b.status === 'Damaged';
      return true;
    });
  }, [domain.badges, activeSiteId, view]);

  if (view === 'templates') {
    const activeTpl =
      domain.badgeTemplates.find((t) => t.id === selectedTemplateId) || domain.badgeTemplates[0];
    return (
      <div className="space-y-6">
        <PageHeader
          title="Modèles de badges & Impression"
          subtitle="Configurez les informations affichées, couleurs, formats et testez le rendu d’impression."
        />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <Card className="lg:col-span-6 space-y-4">
            <div>
              <label className={labelClassName}>Modèle sélectionné</label>
              <Select
                value={activeTpl.id}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className={inputClassName}
              >
                {domain.badgeTemplates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.format})
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={labelClassName}>Couleur d’en-tête</label>
                <input
                  type="color"
                  value={activeTpl.accentColor}
                  onChange={(e) =>
                    updateBadgeTemplate(activeTpl.id, { accentColor: e.target.value })
                  }
                  className="h-10 w-full rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                />
              </div>
              <div>
                <label className={labelClassName}>Format d’impression</label>
                <Select
                  value={activeTpl.format}
                  onChange={(e) =>
                    updateBadgeTemplate(activeTpl.id, {
                      format: e.target.value as 'CR80' | 'A6',
                    })
                  }
                  className={inputClassName}
                >
                  <option value="CR80">CR80 (Carte ISO)</option>
                  <option value="A6">A6 (Porte-badge)</option>
                </Select>
              </div>
            </div>
            <div className="space-y-2 pt-2 text-xs">
              {(
                [
                  ['showPhoto', 'Afficher initiales / photo'],
                  ['showCompany', 'Afficher organisation'],
                  ['showHost', 'Afficher nom de l’hôte'],
                  ['showZone', 'Afficher zone autorisée'],
                  ['showQrCode', 'Afficher QR Code de démonstration'],
                ] as const
              ).map(([field, label]) => (
                <label key={field} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={activeTpl[field]}
                    onChange={(e) =>
                      updateBadgeTemplate(activeTpl.id, { [field]: e.target.checked })
                    }
                  />
                  <span>{label}</span>
                </label>
              ))}
            </div>
          </Card>

          <Card className="lg:col-span-6">
            <BadgeCardPrint
              badgeNumber="PAR-DEMO-001"
              visitorName="Hélène Benoît"
              organization="Orion Cloud Solutions"
              hostName="Antoine Rousseau"
              siteName="PAR-HQ"
              zoneName="Atrium & Salles Clients"
              dateLabel="2026-11-15"
              qrValue="AYO-BADGE-TEMPLATE-DEMO"
              template={activeTpl}
            />
          </Card>
        </div>
      </div>
    );
  }

  const columns: ColumnDef<Badge>[] = [
    {
      key: 'number',
      header: 'N° Badge',
      sortable: true,
      sortValue: (r) => r.badgeNumber,
      render: (r) => <span className="font-mono font-bold">{r.badgeNumber}</span>,
    },
    {
      key: 'template',
      header: 'Modèle',
      render: (r) => domain.badgeTemplates.find((t) => t.id === r.templateId)?.name || r.templateId,
    },
    {
      key: 'site',
      header: 'Site',
      render: (r) => domain.sites.find((s) => s.id === r.siteId)?.code || r.siteId,
    },
    {
      key: 'visitor',
      header: 'Visiteur associé',
      render: (r) => {
        if (!r.assignedVisitorId) return <span className="text-slate-400">—</span>;
        const v = domain.visitors.find((x) => x.id === r.assignedVisitorId);
        return v ? `${v.firstName} ${v.lastName}` : r.assignedVisitorId;
      },
    },
    {
      key: 'status',
      header: 'État',
      render: (r) => <StatusLabel label={r.status} tone={getBadgeStatusTone(r.status)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <div className="flex items-center justify-end gap-1.5">
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Imprimer ${r.badgeNumber}`}
            icon={<Printer className="w-3.5 h-3.5" />}
            onClick={() => setPreviewBadge(r)}
          >
            Aperçu
          </Button>
          {can('badges.manage') && r.status !== 'Available' && r.status !== 'Assigned' && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                updateBadgeStatus(r.id, 'Available');
                pushToast({ type: 'success', title: `Badge ${r.badgeNumber} remis en service` });
              }}
            >
              Rendre dispo
            </Button>
          )}
          {can('badges.manage') && r.status === 'Available' && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                updateBadgeStatus(r.id, 'Under Maintenance');
                pushToast({ type: 'info', title: `Badge ${r.badgeNumber} en maintenance` });
              }}
            >
              Maintenance
            </Button>
          )}
        </div>
      ),
    },
  ];

  const handleCreate = () => {
    const res = createBadge({ badgeNumber, templateId: badgeTplId, siteId: badgeSiteId });
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Erreur', description: res.error });
    } else {
      pushToast({ type: 'success', title: `Badge ${res.data?.badgeNumber} créé` });
      setBadgeNumber('');
      setCreateOpen(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={
          view === 'assignment'
            ? 'Badges attribués'
            : view === 'lost'
            ? 'Badges perdus ou endommagés'
            : 'Inventaire des badges'
        }
        subtitle="Suivi complet du parc de badges physiques, états et modèles imprimables."
        actions={
          can('badges.manage') && (
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => setCreateOpen(true)}
            >
              Ajouter un badge
            </Button>
          )
        }
      />

      <DataTable
        data={badges}
        columns={columns}
        searchPlaceholder="Rechercher n° badge..."
        searchFilter={(r, q) => r.badgeNumber.toLowerCase().includes(q)}
        emptyTitle="Aucun badge dans cette vue"
        emptyDescription="Ajoutez un badge à l’inventaire ou modifiez le filtre de site."
        emptyAction={
          <Button variant="outline" icon={<Award className="w-4 h-4" />} onClick={() => setCreateOpen(true)}>
            Créer un badge
          </Button>
        }
      />

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Nouveau badge d’inventaire"
        footer={
          <>
            <Button variant="outline" onClick={() => setCreateOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCreate}>
              Créer
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className={labelClassName}>Numéro de badge *</label>
            <input
              value={badgeNumber}
              onChange={(e) => setBadgeNumber(e.target.value)}
              className={`${inputClassName} font-mono`}
              placeholder="Ex: PAR-V-015"
            />
          </div>
          <div>
            <label className={labelClassName}>Site</label>
            <Select
              value={badgeSiteId}
              onChange={(e) => setBadgeSiteId(e.target.value)}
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
            <label className={labelClassName}>Modèle</label>
            <Select
              value={badgeTplId}
              onChange={(e) => setBadgeTplId(e.target.value)}
              className={inputClassName}
            >
              {domain.badgeTemplates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(previewBadge)}
        onClose={() => setPreviewBadge(null)}
        title={`Aperçu badge ${previewBadge?.badgeNumber}`}
      >
        {previewBadge && (
          <BadgeCardPrint
            badgeNumber={previewBadge.badgeNumber}
            visitorName={
              previewBadge.assignedVisitorId
                ? (() => {
                    const v = domain.visitors.find((x) => x.id === previewBadge.assignedVisitorId);
                    return v ? `${v.firstName} ${v.lastName}` : 'Visiteur Démo';
                  })()
                : 'Badge Disponible'
            }
            organization={
              previewBadge.assignedVisitorId
                ? domain.visitors.find((x) => x.id === previewBadge.assignedVisitorId)?.organization ||
                  ''
                : 'Stock Réception'
            }
            hostName="Réception"
            siteName={domain.sites.find((s) => s.id === previewBadge.siteId)?.code || ''}
            dateLabel="2026-11-15"
            qrValue={`AYO-BADGE-${previewBadge.badgeNumber}`}
            template={
              domain.badgeTemplates.find((t) => t.id === previewBadge.templateId) ||
              domain.badgeTemplates[0]
            }
          />
        )}
      </Modal>
    </div>
  );
}
