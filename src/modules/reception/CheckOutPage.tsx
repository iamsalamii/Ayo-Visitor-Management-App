import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, LogOut, RotateCcw } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Visit } from '../../core/domain/types';
import {
  calculateVisitDurationMinutes,
  combineDateAndTimeIso,
  extractTimeHm,
  formatDuration,
  getCurrentTimeHm,
  isVisitOverdue,
} from '../../core/domain/stateMachines';
import { useAppStore } from '../../core/state/useAppStore';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  EmptyState,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function CheckOutPage() {
  const [searchParams] = useSearchParams();
  const { can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const simulatedNowIso = useAppStore((s) => s.simulatedNowIso);
  const performCheckOut = useAppStore((s) => s.performCheckOut);
  const correctCheckOutError = useAppStore((s) => s.correctCheckOutError);
  const pushToast = useAppStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [targetVisit, setTargetVisit] = useState<Visit | null>(null);
  const [departureTime, setDepartureTime] = useState(() => getCurrentTimeHm());
  const [badgeReturned, setBadgeReturned] = useState(true);
  const [badgeCondition, setBadgeCondition] = useState<'Available' | 'Lost' | 'Damaged'>('Available');
  const [notes, setNotes] = useState('');
  const [correctTarget, setCorrectTarget] = useState<Visit | null>(null);
  const [correctReason, setCorrectReason] = useState('');

  useEffect(() => {
    const qVisitId = searchParams.get('visitId');
    if (!qVisitId) return;
    const match = domain.visits.find((v) => v.id === qVisitId && v.status === 'Checked-in');
    if (match) {
      setTargetVisit(match);
      const nowHm = getCurrentTimeHm();
      const inHm = extractTimeHm(match.actualCheckInAt);
      const simHm = extractTimeHm(simulatedNowIso);
      const defaultOut =
        inHm && nowHm < inHm ? (simHm && simHm >= inHm ? simHm : inHm) : nowHm;
      setDepartureTime(defaultOut);
      setBadgeReturned(true);
      setBadgeCondition('Available');
    }
  }, [searchParams, domain.visits, simulatedNowIso]);

  const presentVisits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return domain.visits.filter((v) => {
      if (v.status !== 'Checked-in') return false;
      if (activeSiteId !== 'all' && v.siteId !== activeSiteId) return false;
      if (overdueOnly && !isVisitOverdue(v, simulatedNowIso)) return false;
      if (!q) return true;
      const vis = domain.visitors.find((x) => x.id === v.visitorId);
      const bdg = domain.badges.find((b) => b.id === v.badgeId);
      return `${v.code} ${vis?.firstName || ''} ${vis?.lastName || ''} ${bdg?.badgeNumber || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [domain.visits, domain.visitors, domain.badges, activeSiteId, overdueOnly, query, simulatedNowIso]);

  const recentDepartures = useMemo(
    () =>
      domain.visits
        .filter((v) => v.status === 'Checked-out' && (activeSiteId === 'all' || v.siteId === activeSiteId))
        .slice(0, 5),
    [domain.visits, activeSiteId]
  );

  const handleConfirmCheckOut = () => {
    if (!targetVisit) return;
    const res = performCheckOut({
      visitId: targetVisit.id,
      badgeReturned,
      badgeCondition,
      checkOutTime: departureTime,
      notes,
    });
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Erreur check-out', description: res.error });
    } else {
      pushToast({
        type: 'success',
        title: 'Départ confirmé',
        description: `Sortie à ${departureTime} · Durée réelle : ${formatDuration(res.data?.actualDurationMinutes || 0)}.`,
      });
      setTargetVisit(null);
      setNotes('');
    }
  };

  const handleConfirmCorrection = () => {
    if (!correctTarget) return;
    const res = correctCheckOutError(correctTarget.id, correctReason);
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Correction refusée', description: res.error });
    } else {
      pushToast({ type: 'info', title: 'Check-out annulé (correction journalisée)' });
      setCorrectTarget(null);
      setCorrectReason('');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Poste de Check-out Réception"
        subtitle="Enregistrez les départs, vérifiez la restitution des badges et calculez les durées réelles."
      />

      <Card className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Rechercher visiteur, code visite, n° badge..."
            className={`${inputClassName} max-w-md`}
          />
          <label className="flex items-center gap-2 text-xs font-medium cursor-pointer">
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
            />
            <span>Afficher uniquement les visites hors délai</span>
          </label>
        </div>

        {presentVisits.length === 0 ? (
          <EmptyState
            title="Aucun visiteur à enregistrer en départ"
            description="Tous les visiteurs correspondant aux filtres ont déjà effectué leur check-out."
          />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {presentVisits.map((v) => {
              const vis = domain.visitors.find((x) => x.id === v.visitorId);
              const site = domain.sites.find((s) => s.id === v.siteId);
              const badge = domain.badges.find((b) => b.id === v.badgeId);
              const elapsed = v.actualCheckInAt
                ? calculateVisitDurationMinutes(v.actualCheckInAt, simulatedNowIso)
                : 0;
              const overdue = isVisitOverdue(v, simulatedNowIso);

              return (
                <div
                  key={v.id}
                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {vis?.firstName} {vis?.lastName}
                      </p>
                      {overdue && <StatusLabel label="Hors délai" tone="warning" />}
                    </div>
                    <p className="text-xs text-slate-500 font-mono mt-0.5">
                      {v.code} · {site?.code} · Badge : {badge?.badgeNumber || 'Aucun'} · Présent depuis{' '}
                      {formatDuration(elapsed)}
                    </p>
                  </div>
                  {can('visits.checkout') && (
                    <Button
                      variant="primary"
                      size="sm"
                      icon={<LogOut className="w-3.5 h-3.5" />}
                      onClick={() => {
                        setTargetVisit(v);
                        const nowHm = getCurrentTimeHm();
                        const inHm = extractTimeHm(v.actualCheckInAt);
                        const simHm = extractTimeHm(simulatedNowIso);
                        const defaultOut =
                          inHm && nowHm < inHm
                            ? simHm && simHm >= inHm
                              ? simHm
                              : inHm
                            : nowHm;
                        setDepartureTime(defaultOut);
                        setBadgeReturned(true);
                        setBadgeCondition('Available');
                      }}
                    >
                      Enregistrer départ
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Recent Departures + Error Correction */}
      <Card>
        <h2 className="text-base font-bold mb-3">Départs récents (correction possible si erreur)</h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recentDepartures.map((v) => {
            const vis = domain.visitors.find((x) => x.id === v.visitorId);
            return (
              <div key={v.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <div>
                    <p className="font-semibold">
                      {vis?.firstName} {vis?.lastName}
                    </p>
                    <p className="text-xs font-mono text-slate-500">
                      {v.code} · Durée : {formatDuration(v.actualDurationMinutes || 0)}
                    </p>
                  </div>
                </div>
                {can('visits.checkout') && (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<RotateCcw className="w-3.5 h-3.5" />}
                    onClick={() => setCorrectTarget(v)}
                  >
                    Corriger
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      <Modal
        open={Boolean(targetVisit)}
        onClose={() => setTargetVisit(null)}
        title="Confirmer le départ du visiteur"
        footer={
          <>
            <Button variant="outline" onClick={() => setTargetVisit(null)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleConfirmCheckOut}>
              Valider le Check-out
            </Button>
          </>
        }
      >
        {targetVisit && (
          <div className="space-y-4 text-sm">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <p className="text-xs text-slate-500">Heure d’arrivée enregistrée</p>
                <p className="font-mono font-bold text-slate-900 dark:text-white mt-1">
                  {extractTimeHm(targetVisit.actualCheckInAt) || '—'}
                </p>
              </div>
              <div>
                <label htmlFor="co-departure-time" className={labelClassName}>
                  Heure de sortie *
                </label>
                <input
                  id="co-departure-time"
                  type="time"
                  value={departureTime}
                  onChange={(e) => setDepartureTime(e.target.value)}
                  className={`${inputClassName} font-mono`}
                />
              </div>
              <div>
                <p className="text-xs text-slate-500">Durée réelle calculée</p>
                <p className="font-mono font-bold text-indigo-700 dark:text-indigo-400 mt-1">
                  {targetVisit.actualCheckInAt
                    ? formatDuration(
                        calculateVisitDurationMinutes(
                          targetVisit.actualCheckInAt,
                          combineDateAndTimeIso(
                            targetVisit.actualCheckInAt.slice(0, 10),
                            departureTime
                          )
                        )
                      )
                    : '—'}
                </p>
              </div>
            </div>

            {targetVisit.badgeId ? (
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-3">
                <p className="font-semibold">
                  Badge attribué :{' '}
                  <span className="font-mono">
                    {domain.badges.find((b) => b.id === targetVisit.badgeId)?.badgeNumber}
                  </span>
                </p>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={badgeReturned}
                    onChange={(e) => setBadgeReturned(e.target.checked)}
                  />
                  <span>Badge restitué en bon état</span>
                </label>
                {!badgeReturned && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>Un incident de sécurité sera automatiquement créé.</span>
                    </div>
                    <Select
                      aria-label="État du badge non restitué"
                      value={badgeCondition}
                      onChange={(e) =>
                        setBadgeCondition(e.target.value as 'Available' | 'Lost' | 'Damaged')
                      }
                    >
                      <option value="Available">Parti sans restituer (badge reste attribué)</option>
                      <option value="Lost">Badge déclaré perdu</option>
                    </Select>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-slate-600 dark:text-slate-300">
                Aucun badge physique n’était associé à cette visite.
              </p>
            )}
            <div>
              <label className={labelClassName}>Commentaire de départ (facultatif)</label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className={inputClassName}
                placeholder="Observations réception..."
              />
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(correctTarget)}
        onClose={() => setCorrectTarget(null)}
        title="Correction de départ enregistré par erreur"
        footer={
          <>
            <Button variant="outline" onClick={() => setCorrectTarget(null)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleConfirmCorrection}>
              Rétablir comme présent
            </Button>
          </>
        }
      >
        <div>
          <label className={labelClassName}>Motif de la correction *</label>
          <input
            value={correctReason}
            onChange={(e) => setCorrectReason(e.target.value)}
            className={inputClassName}
            placeholder="Ex: Visiteur encore en réunion"
          />
        </div>
      </Modal>
    </div>
  );
}
