import { Copy, ExternalLink, XCircle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  EmptyState,
  PageHeader,
  StatusLabel,
  getVisitStatusTone,
} from '../../shared/components/UI';

export function InvitationDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const cancelInvitation = useAppStore((s) => s.cancelInvitation);
  const duplicateInvitation = useAppStore((s) => s.duplicateInvitation);
  const pushToast = useAppStore((s) => s.pushToast);

  const invitation = domain.invitations.find((i) => i.id === id);

  if (!invitation) {
    return (
      <EmptyState
        title="Invitation introuvable"
        description="Cette invitation n’existe pas."
        action={
          <Button variant="primary" onClick={() => navigate('/app/invitations')}>
            Retour aux invitations
          </Button>
        }
      />
    );
  }

  const visitor = domain.visitors.find((v) => v.id === invitation.visitorId);
  const host = domain.employees.find((e) => e.id === invitation.hostEmployeeId);
  const site = domain.sites.find((s) => s.id === invitation.siteId);
  const purpose = domain.visitPurposes.find((p) => p.id === invitation.purposeId);
  const linkedVisit = domain.visits.find((v) => v.invitationId === invitation.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Invitation ${invitation.code}`}
        subtitle={`${visitor?.firstName} ${visitor?.lastName} · ${site?.name}`}
        actions={
          <>
            <Button
              variant="outline"
              icon={<ExternalLink className="w-4 h-4" />}
              onClick={() => navigate(`/confirm/${invitation.code}`)}
            >
              Page confirmation visiteur
            </Button>
            {can('invitations.create') && (
              <Button
                variant="outline"
                icon={<Copy className="w-4 h-4" />}
                onClick={() => {
                  const res = duplicateInvitation(invitation.id);
                  if (res.ok && res.data) {
                    pushToast({
                      type: 'success',
                      title: 'Invitation dupliquée',
                      description: `Code ${res.data.code}`,
                    });
                    navigate(`/app/invitations/${res.data.id}`);
                  }
                }}
              >
                Dupliquer
              </Button>
            )}
            {can('invitations.cancel') &&
              (invitation.status === 'Prepared' || invitation.status === 'Pending Approval') && (
                <Button
                  variant="outline"
                  icon={<XCircle className="w-4 h-4 text-red-500" />}
                  onClick={() => {
                    cancelInvitation(invitation.id);
                    pushToast({ type: 'info', title: 'Invitation annulée' });
                  }}
                >
                  Annuler
                </Button>
              )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-4">
            <h2 className="text-base font-bold">Détails de l’invitation préparée</h2>
            <StatusLabel
              label={invitation.status}
              tone={getVisitStatusTone(invitation.status)}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <p className="text-xs text-slate-500">Visiteur</p>
              <p className="font-semibold">
                {visitor?.firstName} {visitor?.lastName}
              </p>
              <p className="text-xs text-slate-500">{visitor?.organization}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Hôte</p>
              <p className="font-semibold">
                {host?.firstName} {host?.lastName}
              </p>
              <p className="text-xs text-slate-500">{host?.email}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Planification</p>
              <p className="font-mono font-semibold">
                {invitation.scheduledDate} · {invitation.scheduledTime} ({invitation.durationMinutes} min)
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Motif</p>
              <p className="font-semibold">{purpose?.labelFr}</p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 text-sm">
            <p className="text-xs font-semibold text-slate-500 mb-1">Instructions</p>
            <p>{invitation.instructions}</p>
          </div>

          {linkedVisit && (
            <div className="flex items-center justify-between pt-2">
              <span className="text-xs text-slate-500">
                Visite liée : <strong className="font-mono">{linkedVisit.code}</strong> ({linkedVisit.status})
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => navigate(`/app/visits/${linkedVisit.id}`)}
              >
                Ouvrir la visite
              </Button>
            </div>
          )}
        </Card>

        <Card className="flex flex-col items-center justify-center text-center space-y-3">
          <div className="p-3 bg-white rounded-2xl border border-slate-200">
            <QRCodeSVG value={invitation.qrToken} size={160} level="M" />
          </div>
          <p className="text-xs font-mono font-semibold">{invitation.qrToken}</p>
          <p className="text-xs text-slate-500">
            QR Code de démonstration utilisable sur la borne Kiosk et l’écran Check-in.
          </p>
        </Card>
      </div>
    </div>
  );
}
