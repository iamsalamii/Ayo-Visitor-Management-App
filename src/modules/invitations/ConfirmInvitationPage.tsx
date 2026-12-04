import { useState } from 'react';
import { Calendar, CheckCircle2, MapPin, ShieldCheck, UserCheck } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Link, useParams } from 'react-router-dom';
import { useAppStore } from '../../core/state/useAppStore';
import { BrandLogo } from '../../shared/components/BrandLogo';
import { Button, Card, StatusLabel, getVisitStatusTone } from '../../shared/components/UI';

export function ConfirmInvitationPage() {
  const { code } = useParams<{ code: string }>();
  const domain = useAppStore((s) => s.domain);
  const confirmInvitationByVisitor = useAppStore((s) => s.confirmInvitationByVisitor);
  const [confirmedNow, setConfirmedNow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const invitation = domain.invitations.find(
    (i) => i.code.toLowerCase() === (code || '').toLowerCase()
  );

  if (!invitation) {
    return (
      <div className="min-h-screen bg-[#F6F8FB] dark:bg-[#0B1120] flex items-center justify-center p-6">
        <Card className="max-w-md w-full text-center p-8 space-y-4">
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">
            Invitation introuvable
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Le code <span className="font-mono font-semibold">{code}</span> ne correspond à aucune
            invitation de démonstration.
          </p>
          <Link to="/kiosk">
            <Button variant="primary">Accéder au Visitor Kiosk</Button>
          </Link>
        </Card>
      </div>
    );
  }

  const visitor = domain.visitors.find((v) => v.id === invitation.visitorId);
  const host = domain.employees.find((e) => e.id === invitation.hostEmployeeId);
  const site = domain.sites.find((s) => s.id === invitation.siteId);
  const purpose = domain.visitPurposes.find((p) => p.id === invitation.purposeId);

  const handleConfirm = () => {
    const res = confirmInvitationByVisitor(invitation.code);
    if (!res.ok) {
      setError(res.error || 'Confirmation impossible.');
    } else {
      setConfirmedNow(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F8FB] dark:bg-[#0B1120] py-10 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo size="md" subtitle="Accueil & Visiteurs" />
          <Link to="/login" className="text-xs font-semibold text-indigo-600 hover:underline">
            Espace accueil
          </Link>
        </div>

        <Card className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
            <div>
              <p className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                {invitation.code}
              </p>
              <h1 className="text-2xl font-bold text-slate-900 dark:text-white mt-1">
                Confirmation de visite
              </h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                Interface visiteur simulée — Données locales de démonstration
              </p>
            </div>
            <StatusLabel
              label={invitation.status}
              tone={getVisitStatusTone(invitation.status)}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-center">
            <div className="md:col-span-2 space-y-4 text-sm">
              <div className="flex items-start gap-3">
                <UserCheck className="w-4 h-4 text-indigo-600 mt-1 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Visiteur invité</p>
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {visitor?.firstName} {visitor?.lastName}
                    {visitor?.organization ? ` (${visitor.organization})` : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <Calendar className="w-4 h-4 text-indigo-600 mt-1 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Date, heure & motif</p>
                  <p className="font-semibold font-mono text-slate-900 dark:text-white">
                    {invitation.scheduledDate} · {invitation.scheduledTime} ({invitation.durationMinutes} min)
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {purpose?.labelFr} · Hôte : {host?.firstName} {host?.lastName}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <MapPin className="w-4 h-4 text-indigo-600 mt-1 shrink-0" />
                <div>
                  <p className="text-xs text-slate-500">Site d’accueil</p>
                  <p className="font-semibold text-slate-900 dark:text-white">{site?.name}</p>
                  <p className="text-xs text-slate-500">{site?.address}, {site?.city}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <QRCodeSVG value={invitation.qrToken} size={132} level="M" />
              <span className="text-[11px] font-mono text-slate-500 mt-2.5 text-center">
                QR Code de démonstration
              </span>
            </div>
          </div>

          {invitation.instructions && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700 text-sm text-slate-700 dark:text-slate-200">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-1">
                Instructions d’accueil
              </p>
              <p>{invitation.instructions}</p>
            </div>
          )}

          {error && (
            <p className="text-sm text-red-600 dark:text-red-400 font-medium">{error}</p>
          )}

          {invitation.confirmedByVisitorAt || confirmedNow ? (
            <div className="flex items-center gap-3 p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                Présence confirmée et consignes acceptées. Présentez ce QR code sur la borne Kiosk
                ou à la réception à votre arrivée.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>Conformité & consignes de sécurité incluses</span>
              </div>
              <Button variant="primary" size="lg" onClick={handleConfirm}>
                Confirmer ma venue (Démo)
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
