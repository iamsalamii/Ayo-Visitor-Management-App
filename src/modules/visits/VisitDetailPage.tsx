import { useState } from 'react';
import {
  AlertTriangle,
  Award,
  Clock,
  LogOut,
  RotateCcw,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  extractTimeHm,
  formatDuration,
  getCurrentTimeHm,
  isVisitOverdue,
} from '../../core/domain/stateMachines';
import { formatSiteDateTime } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { BadgeCardPrint } from '../../shared/components/BadgeCardPrint';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  getVisitStatusTone,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function VisitDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const language = useAppStore((s) => s.language);
  const simulatedNowIso = useAppStore((s) => s.simulatedNowIso);
  const performCheckIn = useAppStore((s) => s.performCheckIn);
  const performCheckOut = useAppStore((s) => s.performCheckOut);
  const extendVisitDuration = useAppStore((s) => s.extendVisitDuration);
  const cancelVisit = useAppStore((s) => s.cancelVisit);
  const correctCheckOutError = useAppStore((s) => s.correctCheckOutError);
  const pushToast = useAppStore((s) => s.pushToast);

  const visit = domain.visits.find((v) => v.id === id);

  const [checkInModalOpen, setCheckInModalOpen] = useState(false);
  const [selectedBadgeId, setSelectedBadgeId] = useState('');
  const [arrivalTime, setArrivalTime] = useState(() => getCurrentTimeHm());
  const [checkOutModalOpen, setCheckOutModalOpen] = useState(false);
  const [departureTime, setDepartureTime] = useState(() => getCurrentTimeHm());
  const [badgeReturned, setBadgeReturned] = useState(true);
  const [badgeCondition, setBadgeCondition] = useState<'Available' | 'Lost' | 'Damaged'>('Available');
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [printBadgeOpen, setPrintBadgeOpen] = useState(false);

  if (!visit) {
    return (
      <EmptyState
        title="Visite introuvable"
        description="Cette visite n’existe pas ou a été réinitialisée."
        action={
          <Button variant="primary" onClick={() => navigate('/app/visits')}>
            Retour aux visites
          </Button>
        }
      />
    );
  }

  const visitor = domain.visitors.find((v) => v.id === visit.visitorId);
  const host = domain.employees.find((e) => e.id === visit.hostEmployeeId);
  const site = domain.sites.find((s) => s.id === visit.siteId);
  const building = domain.buildings.find((b) => b.id === visit.buildingId);
  const zone = domain.zones.find((z) => z.id === visit.zoneId);
  const purpose = domain.visitPurposes.find((p) => p.id === visit.purposeId);
  const badge = domain.badges.find((b) => b.id === visit.badgeId);
  const availableBadges = domain.badges.filter(
    (b) => b.siteId === visit.siteId && b.status === 'Available'
  );
  const badgeTemplate =
    domain.badgeTemplates.find((t) => t.id === badge?.templateId) ||
    domain.badgeTemplates[0];
  const overdue = isVisitOverdue(visit, simulatedNowIso);

  const handleCheckIn = () => {
    const res = performCheckIn({
      visitId: visit.id,
      badgeId: selectedBadgeId || availableBadges[0]?.id,
      checkInTime: arrivalTime,
      overrideSiteMismatch: true,
      complianceAccepted: true,
      safetyAccepted: true,
    });
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Check-in refusé', description: res.error });
    } else {
      pushToast({ type: 'success', title: 'Check-in validé' });
      setCheckInModalOpen(false);
    }
  };

  const handleCheckOut = () => {
    const res = performCheckOut({
      visitId: visit.id,
      badgeReturned,
      badgeCondition,
      checkOutTime: departureTime,
    });
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Erreur check-out', description: res.error });
    } else {
      pushToast({ type: 'success', title: 'Départ enregistré' });
      setCheckOutModalOpen(false);
    }
  };

  const handleCorrection = () => {
    const res = correctCheckOutError(visit.id, correctionReason);
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Correction refusée', description: res.error });
    } else {
      pushToast({ type: 'info', title: 'Départ annulé (correction tracée)' });
      setCorrectionModalOpen(false);
      setCorrectionReason('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Visite ${visit.code}`}
        subtitle={`${visitor?.firstName} ${visitor?.lastName} (${visitor?.organization}) · ${site?.name}`}
        actions={
          <>
            {(visit.status === 'Scheduled' || visit.status === 'Approved') && can('visits.checkin') && (
              <Button
                variant="primary"
                icon={<UserCheck className="w-4 h-4" />}
                onClick={() => {
                  setSelectedBadgeId(availableBadges[0]?.id || '');
                  setArrivalTime(getCurrentTimeHm());
                  setCheckInModalOpen(true);
                }}
              >
                Effectuer Check-in
              </Button>
            )}
            {visit.status === 'Checked-in' && can('visits.checkout') && (
              <>
                <Button
                  variant="outline"
                  icon={<Clock className="w-4 h-4" />}
                  onClick={() => {
                    extendVisitDuration(visit.id, 30);
                    pushToast({ type: 'info', title: 'Durée prolongée de +30 min' });
                  }}
                >
                  +30 min
                </Button>
                <Button
                  variant="primary"
                  icon={<LogOut className="w-4 h-4" />}
                  onClick={() => setCheckOutModalOpen(true)}
                >
                  Enregistrer Check-out
                </Button>
              </>
            )}
            {visit.status === 'Checked-out' && can('visits.checkin') && (
              <Button
                variant="outline"
                icon={<RotateCcw className="w-4 h-4" />}
                onClick={() => setCorrectionModalOpen(true)}
              >
                Corriger départ
              </Button>
            )}
            {(visit.status === 'Scheduled' || visit.status === 'Approved' || visit.status === 'Pending Approval') &&
              can('invitations.cancel') && (
                <Button
                  variant="outline"
                  icon={<XCircle className="w-4 h-4" />}
                  onClick={() => {
                    const res = cancelVisit(visit.id, 'Annulation manuelle');
                    pushToast({
                      type: res.ok ? 'info' : 'error',
                      title: res.ok ? 'Visite annulée' : res.error || 'Erreur',
                    });
                  }}
                >
                  Annuler
                </Button>
              )}
            {badge && (
              <Button
                variant="outline"
                icon={<Award className="w-4 h-4" />}
                onClick={() => setPrintBadgeOpen(true)}
              >
                Aperçu / Imprimer badge
              </Button>
            )}
          </>
        }
      />

      {overdue && (
        <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50 dark:border-amber-900 dark:bg-amber-950/40 flex items-center gap-3 text-amber-900 dark:text-amber-200 text-sm">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>
            Cette visite dépasse sa durée prévue ({formatDuration(visit.expectedDurationMinutes)}).
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-500 uppercase">Statut & Source</h2>
            <StatusLabel label={visit.status} tone={getVisitStatusTone(visit.status)} />
          </div>
          <div className="text-sm space-y-1.5">
            <p>
              Source : <strong className="font-mono">{visit.source}</strong>
            </p>
            <p>
              Motif : <strong>{purpose?.labelFr}</strong>
            </p>
            <p>
              Conformité :{' '}
              <strong>{visit.complianceAccepted ? 'Acceptée (démo)' : 'En attente'}</strong>
            </p>
            {visit.rejectionReason && (
              <p className="text-xs text-red-600 dark:text-red-400 pt-1">
                Motif du refus : {visit.rejectionReason}
              </p>
            )}
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-bold text-slate-500 uppercase">Lieu & Hôte</h2>
          <div className="text-sm space-y-1.5">
            <p className="font-semibold">{site?.name}</p>
            <p className="text-xs text-slate-500">
              {building?.name || 'Bâtiment principal'} {zone ? `· Zone ${zone.name}` : ''}
            </p>
            <p className="pt-1">
              Hôte :{' '}
              <strong>
                {host?.firstName} {host?.lastName}
              </strong>
            </p>
            <p className="text-xs text-slate-500">{host?.email}</p>
          </div>
        </Card>

        <Card className="space-y-3">
          <h2 className="text-sm font-bold text-slate-500 uppercase">Horaires & Badge</h2>
          <div className="text-sm space-y-1.5 font-mono">
            <p>
              Prévu : {visit.scheduledDate} {visit.scheduledTime} ({formatDuration(visit.expectedDurationMinutes)})
            </p>
            <p>
              Arrivée réelle :{' '}
              {visit.actualCheckInAt
                ? formatSiteDateTime(visit.actualCheckInAt, site?.timezone || 'Europe/Paris', language)
                : '—'}
            </p>
            <p>
              Départ réel :{' '}
              {visit.actualCheckOutAt
                ? formatSiteDateTime(visit.actualCheckOutAt, site?.timezone || 'Europe/Paris', language)
                : '—'}
            </p>
            <p className="pt-1">
              Badge : <strong>{badge ? badge.badgeNumber : 'Aucun attribué'}</strong>
            </p>
          </div>
        </Card>
      </div>

      {visit.notes && (
        <Card>
          <h2 className="text-sm font-bold mb-1.5">Commentaires & Traçabilité</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">{visit.notes}</p>
        </Card>
      )}

      {/* Modals */}
      <Modal
        open={checkInModalOpen}
        onClose={() => setCheckInModalOpen(false)}
        title="Finaliser le Check-in"
        footer={
          <>
            <Button variant="outline" onClick={() => setCheckInModalOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCheckIn}>
              Confirmer Check-in
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div>
            <label htmlFor="vd-arrival-time" className={labelClassName}>
              Heure d’arrivée *
            </label>
            <input
              id="vd-arrival-time"
              type="time"
              value={arrivalTime}
              onChange={(e) => setArrivalTime(e.target.value)}
              className={`${inputClassName} font-mono`}
            />
          </div>
          <div>
            <label htmlFor="vd-badge-select" className={labelClassName}>
              Badge disponible à attribuer
            </label>
            <Select
              id="vd-badge-select"
              value={selectedBadgeId}
              onChange={(e) => setSelectedBadgeId(e.target.value)}
            >
              <option value="">Sans badge physique</option>
              {availableBadges.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.badgeNumber}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </Modal>

      <Modal
        open={checkOutModalOpen}
        onClose={() => setCheckOutModalOpen(false)}
        title="Enregistrer le départ"
        footer={
          <>
            <Button variant="outline" onClick={() => setCheckOutModalOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCheckOut}>
              Valider Check-out
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-sm">
          <div>
            <label htmlFor="vd-departure-time" className={labelClassName}>
              Heure de sortie * (arrivée : {extractTimeHm(visit.actualCheckInAt) || '—'})
            </label>
            <input
              id="vd-departure-time"
              type="time"
              value={departureTime}
              onChange={(e) => setDepartureTime(e.target.value)}
              className={`${inputClassName} font-mono`}
            />
          </div>
          {visit.badgeId ? (
            <div className="space-y-3">
              <p>
                Badge attribué : <strong className="font-mono">{badge?.badgeNumber}</strong>
              </p>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={badgeReturned}
                  onChange={(e) => setBadgeReturned(e.target.checked)}
                />
                <span>Le badge a été restitué par le visiteur</span>
              </label>
              {!badgeReturned && (
                <div>
                  <label htmlFor="vd-badge-cond" className={labelClassName}>
                    État du badge non restitué
                  </label>
                  <Select
                    id="vd-badge-cond"
                    value={badgeCondition}
                    onChange={(e) => setBadgeCondition(e.target.value as 'Available' | 'Lost' | 'Damaged')}
                  >
                    <option value="Available">Conservé (reste attribué — incident créé)</option>
                    <option value="Lost">Déclaré perdu (incident créé)</option>
                  </Select>
                </div>
              )}
            </div>
          ) : (
            <p className="text-slate-600 dark:text-slate-300">
              Confirmez-vous la clôture de la visite et l’enregistrement de l’heure de départ ?
            </p>
          )}
        </div>
      </Modal>

      <Modal
        open={correctionModalOpen}
        onClose={() => setCorrectionModalOpen(false)}
        title="Corriger un départ enregistré par erreur"
        footer={
          <>
            <Button variant="outline" onClick={() => setCorrectionModalOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleCorrection}>
              Réactiver la présence
            </Button>
          </>
        }
      >
        <div>
          <label className={labelClassName}>Motif de correction (obligatoire pour audit) *</label>
          <input
            value={correctionReason}
            onChange={(e) => setCorrectionReason(e.target.value)}
            className={inputClassName}
            placeholder="Ex: Erreur de sélection au comptoir"
          />
        </div>
      </Modal>

      <Modal
        open={printBadgeOpen}
        onClose={() => setPrintBadgeOpen(false)}
        title="Prévisualisation & Impression du badge"
      >
        {badge && (
          <BadgeCardPrint
            badgeNumber={badge.badgeNumber}
            visitorName={`${visitor?.firstName || ''} ${visitor?.lastName || ''}`}
            organization={visitor?.organization || ''}
            hostName={`${host?.firstName || ''} ${host?.lastName || ''}`}
            siteName={site?.code || ''}
            zoneName={zone?.name}
            dateLabel={visit.scheduledDate}
            qrValue={`AYO-BADGE-${badge.badgeNumber}-${visit.code}`}
            template={badgeTemplate}
          />
        )}
      </Modal>
    </div>
  );
}
