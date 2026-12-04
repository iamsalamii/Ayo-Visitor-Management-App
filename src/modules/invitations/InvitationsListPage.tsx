import { useState } from 'react';
import { Copy, ExternalLink, Plus, QrCode, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate } from 'react-router-dom';
import { Invitation } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { ColumnDef, DataTable } from '../../shared/components/DataTable';
import {
  Button,
  Card,
  Modal,
  PageHeader,
  StatusLabel,
  getVisitStatusTone,
} from '../../shared/components/UI';

const INVITATION_TEMPLATES = [
  {
    name: 'Accueil Client Standard',
    duration: 60,
    instructions: 'Présentez-vous à la réception principale muni de ce QR code de démonstration.',
    requireCompliance: true,
    requireSafety: false,
  },
  {
    name: 'Intervention Prestataire',
    duration: 180,
    instructions: 'Port des EPI obligatoire dès le poste de sécurité.',
    requireCompliance: true,
    requireSafety: true,
  },
  {
    name: 'Entretien Candidat',
    duration: 60,
    instructions: 'Enregistrez-vous sur la borne Kiosk à votre arrivée.',
    requireCompliance: true,
    requireSafety: false,
  },
  {
    name: 'VIP Concierge',
    duration: 90,
    instructions: 'Accueil personnalisé en salon exécutif.',
    requireCompliance: false,
    requireSafety: false,
  },
];

export function InvitationsListPage({ templatesOnly = false }: { templatesOnly?: boolean }) {
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const duplicateInvitation = useAppStore((s) => s.duplicateInvitation);
  const cancelInvitation = useAppStore((s) => s.cancelInvitation);
  const pushToast = useAppStore((s) => s.pushToast);

  const [qrPreview, setQrPreview] = useState<Invitation | null>(null);

  const invitations = domain.invitations.filter(
    (i) => activeSiteId === 'all' || i.siteId === activeSiteId
  );

  const getVisitor = (id: string) => domain.visitors.find((v) => v.id === id);
  const getHost = (id: string) => domain.employees.find((e) => e.id === id);
  const getSite = (id: string) => domain.sites.find((s) => s.id === id);

  if (templatesOnly) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Modèles d’invitation"
          subtitle="Modèles préconfigurés pour accélérer la création d’invitations."
          actions={
            can('invitations.create') && (
              <Button
                variant="primary"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => navigate('/app/invitations/new')}
              >
                Créer une invitation
              </Button>
            )
          }
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {INVITATION_TEMPLATES.map((tpl) => (
            <Card key={tpl.name} className="flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-base font-bold">{tpl.name}</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Durée par défaut : {tpl.duration} min ·{' '}
                  {tpl.requireSafety ? 'Consignes sécurité obligatoires' : 'Conformité standard'}
                </p>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-3">{tpl.instructions}</p>
              </div>
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    navigate(`/app/invitations/new?template=${encodeURIComponent(tpl.name)}`)
                  }
                >
                  Utiliser ce modèle
                </Button>
              </div>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const columns: ColumnDef<Invitation>[] = [
    {
      key: 'code',
      header: 'Code',
      sortable: true,
      sortValue: (r) => r.code,
      render: (r) => (
        <div>
          <p className="font-mono font-semibold text-xs text-slate-900 dark:text-white">{r.code}</p>
          <p className="text-[11px] text-slate-400">{r.templateName || 'Standard'}</p>
        </div>
      ),
    },
    {
      key: 'visitor',
      header: 'Visiteur',
      render: (r) => {
        const v = getVisitor(r.visitorId);
        return (
          <div>
            <p className="font-semibold">
              {v ? `${v.firstName} ${v.lastName}` : r.visitorId}
            </p>
            <p className="text-xs text-slate-500">{v?.organization}</p>
          </div>
        );
      },
    },
    {
      key: 'host',
      header: 'Hôte & Site',
      render: (r) => {
        const h = getHost(r.hostEmployeeId);
        const s = getSite(r.siteId);
        return (
          <div className="text-xs">
            <p className="font-medium">{h ? `${h.firstName} ${h.lastName}` : '—'}</p>
            <p className="text-slate-500">{s?.code}</p>
          </div>
        );
      },
    },
    {
      key: 'date',
      header: 'Date & Heure',
      sortable: true,
      sortValue: (r) => `${r.scheduledDate} ${r.scheduledTime}`,
      render: (r) => (
        <span className="font-mono text-xs tabular-nums">
          {r.scheduledDate} · {r.scheduledTime}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Statut',
      render: (r) => <StatusLabel label={r.status} tone={getVisitStatusTone(r.status)} />,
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
            aria-label={`QR Code ${r.code}`}
            icon={<QrCode className="w-3.5 h-3.5" />}
            onClick={() => setQrPreview(r)}
          >
            QR
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Lien confirmation ${r.code}`}
            icon={<ExternalLink className="w-3.5 h-3.5" />}
            onClick={() => navigate(`/confirm/${r.code}`)}
          >
            Confirmer
          </Button>
          {can('invitations.create') && (
            <Button
              variant="ghost"
              size="sm"
              aria-label={`Dupliquer ${r.code}`}
              icon={<Copy className="w-3.5 h-3.5" />}
              onClick={() => {
                const res = duplicateInvitation(r.id);
                if (res.ok && res.data) {
                  pushToast({
                    type: 'success',
                    title: 'Invitation dupliquée',
                    description: `Nouveau code : ${res.data.code}`,
                  });
                }
              }}
            />
          )}
          {can('invitations.cancel') &&
            (r.status === 'Prepared' || r.status === 'Pending Approval' || r.status === 'Draft') && (
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Annuler ${r.code}`}
                icon={<XCircle className="w-3.5 h-3.5 text-red-500" />}
                onClick={() => {
                  const res = cancelInvitation(r.id);
                  pushToast({
                    type: res.ok ? 'info' : 'error',
                    title: res.ok ? 'Invitation annulée' : res.error || 'Erreur',
                  });
                }}
              />
            )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Gestion des invitations"
        subtitle="Préparez des invitations, générez des QR Codes de démonstration et suivez les préinscriptions."
        actions={
          can('invitations.create') && (
            <Button
              variant="primary"
              icon={<Plus className="w-4 h-4" />}
              onClick={() => navigate('/app/invitations/new')}
            >
              Créer une invitation
            </Button>
          )
        }
      />

      <DataTable
        data={invitations}
        columns={columns}
        searchPlaceholder="Rechercher code INV, visiteur, organisation..."
        searchFilter={(r, q) => {
          const v = getVisitor(r.visitorId);
          return `${r.code} ${v?.firstName || ''} ${v?.lastName || ''} ${v?.organization || ''}`
            .toLowerCase()
            .includes(q);
        }}
        onRowClick={(r) => navigate(`/app/invitations/${r.id}`)}
      />

      <Modal
        open={Boolean(qrPreview)}
        onClose={() => setQrPreview(null)}
        title={`QR Code de démonstration — ${qrPreview?.code}`}
        maxWidth="max-w-sm"
      >
        {qrPreview && (
          <div className="flex flex-col items-center text-center space-y-3 py-2">
            <div className="p-4 bg-white rounded-2xl border border-slate-200">
              <QRCodeSVG value={qrPreview.qrToken} size={180} level="M" />
            </div>
            <p className="text-xs font-mono text-slate-500">{qrPreview.qrToken}</p>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setQrPreview(null);
                navigate(`/confirm/${qrPreview.code}`);
              }}
            >
              Ouvrir la page de confirmation visiteur
            </Button>
          </div>
        )}
      </Modal>
    </div>
  );
}
