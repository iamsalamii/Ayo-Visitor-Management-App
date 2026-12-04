import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  QrCode,
  Search,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  calculateVisitDurationMinutes,
  combineDateAndTimeIso,
  formatDuration,
  getCurrentTimeHm,
  isVisitorRestrictedForSite,
} from '../../core/domain/stateMachines';
import { PHONE_COUNTRY_CODES } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { BadgeCardPrint } from '../../shared/components/BadgeCardPrint';
import {
  Button,
  Card,
  Modal,
  PageHeader,
  Select,
  StatusLabel,
  getVisitStatusTone,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function CheckInPage() {
  const navigate = useNavigate();
  const { accessibleSites, can } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const performCheckIn = useAppStore((s) => s.performCheckIn);
  const performCheckOut = useAppStore((s) => s.performCheckOut);
  const createWalkInVisit = useAppStore((s) => s.createWalkInVisit);
  const createVisitor = useAppStore((s) => s.createVisitor);
  const createIncident = useAppStore((s) => s.createIncident);
  const pushToast = useAppStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [qrInput, setQrInput] = useState('');
  const [selectedVisitId, setSelectedVisitId] = useState<string | null>(null);
  const [selectedBadgeId, setSelectedBadgeId] = useState('');
  const [arrivalTime, setArrivalTime] = useState(() => getCurrentTimeHm());
  const [departureTime, setDepartureTime] = useState('');
  const [overrideSite, setOverrideSite] = useState(false);
  const [checkedInSummaryVisitId, setCheckedInSummaryVisitId] = useState<string | null>(null);

  // Walk-in Modal State
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInNewVisitor, setWalkInNewVisitor] = useState(false);
  const [walkInVisitorId, setWalkInVisitorId] = useState(domain.visitors[0]?.id || '');
  const [wiFirst, setWiFirst] = useState('');
  const [wiLast, setWiLast] = useState('');
  const [wiPhoneCode, setWiPhoneCode] = useState('+33');
  const [wiPhone, setWiPhone] = useState('');
  const [wiEmail, setWiEmail] = useState('');
  const [wiOrg, setWiOrg] = useState('');
  const [wiSiteId, setWiSiteId] = useState(
    activeSiteId !== 'all' ? activeSiteId : accessibleSites[0]?.id || domain.sites[0]?.id || ''
  );
  const [wiHostId, setWiHostId] = useState(domain.employees.find((e) => e.isHost)?.id || '');
  const [wiPurposeId, setWiPurposeId] = useState(domain.visitPurposes[0]?.id || 'pur-meeting');
  const [wiBadgeId, setWiBadgeId] = useState('');
  const [wiArrivalTime, setWiArrivalTime] = useState(() => getCurrentTimeHm());
  const [wiDepartureTime, setWiDepartureTime] = useState('');
  const [wiCompliance, setWiCompliance] = useState(true);

  const expectedVisits = useMemo(() => {
    const q = query.trim().toLowerCase();
    return domain.visits.filter((v) => {
      if (activeSiteId !== 'all' && v.siteId !== activeSiteId) return false;
      if (v.status === 'Checked-out' || v.status === 'Cancelled' || v.status === 'Rejected') {
        return false;
      }
      if (!q) return true;
      const vis = domain.visitors.find((x) => x.id === v.visitorId);
      const inv = domain.invitations.find((x) => x.id === v.invitationId);
      return `${v.code} ${inv?.code || ''} ${vis?.firstName || ''} ${vis?.lastName || ''} ${vis?.organization || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [domain.visits, domain.visitors, domain.invitations, activeSiteId, query]);

  const recentCheckIns = useMemo(
    () =>
      domain.visits
        .filter((v) => v.status === 'Checked-in' && (activeSiteId === 'all' || v.siteId === activeSiteId))
        .slice(0, 4),
    [domain.visits, activeSiteId]
  );

  const selectedVisit = domain.visits.find((v) => v.id === selectedVisitId);
  const selectedVisitor = selectedVisit
    ? domain.visitors.find((v) => v.id === selectedVisit.visitorId)
    : undefined;
  const selectedHost = selectedVisit
    ? domain.employees.find((e) => e.id === selectedVisit.hostEmployeeId)
    : undefined;
  const selectedSite = selectedVisit
    ? domain.sites.find((s) => s.id === selectedVisit.siteId)
    : undefined;

  const siteAvailableBadges = useMemo(() => {
    const targetSiteId = selectedVisit?.siteId || wiSiteId;
    return domain.badges.filter((b) => b.siteId === targetSiteId && b.status === 'Available');
  }, [domain.badges, selectedVisit, wiSiteId]);

  const activeRestriction =
    selectedVisit && selectedVisitor
      ? isVisitorRestrictedForSite(
          selectedVisitor.id,
          selectedVisit.siteId,
          domain.restrictions,
          DEMO_TODAY
        )
      : undefined;

  const siteMismatch =
    selectedVisit && activeSiteId !== 'all' && activeSiteId !== selectedVisit.siteId;

  const handleSimulatedQrScan = () => {
    const token = qrInput.trim().toLowerCase();
    if (!token) return;
    const inv = domain.invitations.find(
      (i) => i.code.toLowerCase() === token || i.qrToken.toLowerCase() === token
    );
    if (!inv) {
      pushToast({
        type: 'warning',
        title: 'QR Code non reconnu',
        description: 'Aucune invitation ne correspond à ce code de démonstration.',
      });
      return;
    }
    const visit = domain.visits.find((v) => v.invitationId === inv.id);
    if (visit) {
      setSelectedVisitId(visit.id);
      const firstBadge = domain.badges.find(
        (b) => b.siteId === visit.siteId && b.status === 'Available'
      );
      setSelectedBadgeId(firstBadge?.id || '');
      setArrivalTime(getCurrentTimeHm());
      setDepartureTime('');
      setOverrideSite(false);
    }
  };

  const handleConfirmCheckIn = () => {
    if (!selectedVisit) return;
    const trimmedOut = departureTime.trim();
    if (trimmedOut) {
      const inIso = combineDateAndTimeIso(selectedVisit.scheduledDate || DEMO_TODAY, arrivalTime);
      const outIso = combineDateAndTimeIso(selectedVisit.scheduledDate || DEMO_TODAY, trimmedOut);
      if (new Date(outIso).getTime() < new Date(inIso).getTime()) {
        pushToast({
          type: 'error',
          title: 'Horaire invalide',
          description: 'L’heure de départ ne peut pas être antérieure à l’heure d’arrivée.',
        });
        return;
      }
    }
    const res = performCheckIn({
      visitId: selectedVisit.id,
      badgeId: selectedBadgeId || undefined,
      checkInTime: arrivalTime,
      overrideSiteMismatch: overrideSite,
      complianceAccepted: true,
      safetyAccepted: true,
    });
    if (!res.ok) {
      pushToast({ type: 'error', title: 'Check-in bloqué', description: res.error });
      return;
    }
    if (trimmedOut) {
      const coRes = performCheckOut({
        visitId: selectedVisit.id,
        badgeReturned: true,
        badgeCondition: 'Available',
        checkOutTime: trimmedOut,
      });
      if (!coRes.ok) {
        pushToast({ type: 'error', title: 'Erreur heure de départ', description: coRes.error });
        return;
      }
      pushToast({
        type: 'success',
        title: 'Arrivée et départ enregistrés',
        description: `${selectedVisitor?.firstName} ${selectedVisitor?.lastName} · ${arrivalTime} → ${trimmedOut}`,
      });
    } else {
      pushToast({
        type: 'success',
        title: 'Check-in validé',
        description: `${selectedVisitor?.firstName} ${selectedVisitor?.lastName} enregistré(e) à ${arrivalTime}.`,
      });
    }
    setCheckedInSummaryVisitId(selectedVisit.id);
    setSelectedVisitId(null);
  };

  const handleReportDeniedIncident = () => {
    if (!selectedVisit || !selectedVisitor) return;
    createIncident({
      category: 'Access Denied',
      severity: 'High',
      siteId: selectedVisit.siteId,
      visitorId: selectedVisitor.id,
      visitId: selectedVisit.id,
      description: `Refus d’accès au check-in pour ${selectedVisitor.firstName} ${selectedVisitor.lastName} : ${
        activeRestriction?.reason || 'Statut invalide'
      }`,
      assigneeName: 'Nadia Benali',
    });
    pushToast({
      type: 'info',
      title: 'Incident sécurité créé',
      description: 'Le refus d’accès a été journalisé dans le module Sécurité.',
    });
  };

  const handleWalkInSubmit = () => {
    let targetVisId = walkInVisitorId;
    if (walkInNewVisitor) {
      if (!wiFirst.trim() || !wiLast.trim() || !wiPhone.trim()) {
        pushToast({
          type: 'warning',
          title: 'Prénom, nom et téléphone obligatoires',
        });
        return;
      }
      const vRes = createVisitor({
        firstName: wiFirst.trim(),
        lastName: wiLast.trim(),
        email: wiEmail.trim(),
        phoneCountryCode: wiPhoneCode,
        phone: wiPhone.trim(),
        organization: wiOrg.trim(),
        jobTitle: '',
        visitorTypeId: 'vt-client',
        status: 'Active',
        preferredLanguage: 'fr',
      });
      if (!vRes.ok || !vRes.data) return;
      targetVisId = vRes.data.id;
    }

    const bld = domain.buildings.find((b) => b.siteId === wiSiteId);
    const res = createWalkInVisit({
      visitorId: targetVisId,
      hostEmployeeId: wiHostId,
      siteId: wiSiteId,
      buildingId: bld?.id || '',
      purposeId: wiPurposeId,
      durationMinutes: 60,
      checkInTime: wiArrivalTime,
      checkOutTime: wiDepartureTime.trim() || undefined,
      badgeId: !wiDepartureTime.trim() && wiBadgeId ? wiBadgeId : undefined,
      complianceAccepted: wiCompliance,
      safetyAccepted: wiCompliance,
      immediateCheckIn: true,
      notes: 'Enregistrement visiteur à pied réception.',
    });

    if (!res.ok || !res.data) {
      pushToast({ type: 'error', title: 'Enregistrement refusé', description: res.error });
      return;
    }

    pushToast({
      type: 'success',
      title:
        res.data.status === 'Checked-out'
          ? 'Passage complet enregistré'
          : res.data.status === 'Checked-in'
          ? 'Visiteur à pied enregistré'
          : 'Demande soumise',
      description: `Visite ${res.data.code} · Statut : ${res.data.status}`,
    });
    setWalkInOpen(false);
    if (res.data.status === 'Checked-in') {
      setCheckedInSummaryVisitId(res.data.id);
    }
  };

  const summaryVisit = domain.visits.find((v) => v.id === checkedInSummaryVisitId);
  const summaryVisitor = summaryVisit
    ? domain.visitors.find((v) => v.id === summaryVisit.visitorId)
    : undefined;
  const summaryHost = summaryVisit
    ? domain.employees.find((e) => e.id === summaryVisit.hostEmployeeId)
    : undefined;
  const summarySite = summaryVisit
    ? domain.sites.find((s) => s.id === summaryVisit.siteId)
    : undefined;
  const summaryBadge = summaryVisit
    ? domain.badges.find((b) => b.id === summaryVisit.badgeId)
    : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accueil & Arrivées (Check-in)"
        subtitle="Enregistrez les visiteurs attendus, scannez un QR Code ou accueillez une personne sans rendez-vous."
        actions={
          can('visits.create') && (
            <Button
              variant="primary"
              icon={<UserPlus className="w-4 h-4" />}
              onClick={() => {
                const b = domain.badges.find(
                  (x) => x.siteId === wiSiteId && x.status === 'Available'
                );
                setWiBadgeId(b?.id || '');
                setWiArrivalTime(getCurrentTimeHm());
                setWiDepartureTime('');
                setWalkInOpen(true);
              }}
            >
              Visiteur à pied (sans RDV)
            </Button>
          )
        }
      />

      {/* Quick QR Scan & Search Bar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 space-y-4">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher visiteur, organisation, code VST ou INV..."
                className={`${inputClassName} pl-10`}
              />
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[420px] overflow-y-auto">
            {expectedVisits.length === 0 ? (
              <p className="text-sm text-slate-500 py-8 text-center">
                Aucune visite trouvée pour cette recherche.
              </p>
            ) : (
              expectedVisits.map((v) => {
                const vis = domain.visitors.find((x) => x.id === v.visitorId);
                const host = domain.employees.find((x) => x.id === v.hostEmployeeId);
                const site = domain.sites.find((x) => x.id === v.siteId);
                const isSelected = selectedVisitId === v.id;

                return (
                  <div
                    key={v.id}
                    className={`py-3 px-2 rounded-xl flex items-center justify-between gap-3 transition-colors ${
                      isSelected ? 'bg-indigo-50/70 dark:bg-indigo-950/30' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {vis?.firstName} {vis?.lastName}{' '}
                        <span className="font-normal text-slate-500">· {vis?.organization}</span>
                      </p>
                      <p className="text-xs text-slate-500 font-mono mt-0.5">
                        {v.code} · {v.scheduledDate} {v.scheduledTime} · {site?.code} · Hôte :{' '}
                        {host?.firstName} {host?.lastName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <StatusLabel label={v.status} tone={getVisitStatusTone(v.status)} />
                      <Button
                        variant={isSelected ? 'primary' : 'outline'}
                        size="sm"
                        onClick={() => {
                          setSelectedVisitId(v.id);
                          const b = domain.badges.find(
                            (x) => x.siteId === v.siteId && x.status === 'Available'
                          );
                          setSelectedBadgeId(b?.id || '');
                          setArrivalTime(getCurrentTimeHm());
                          setDepartureTime('');
                          setOverrideSite(false);
                        }}
                      >
                        Sélectionner
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Right Panel: Simulated QR Scanner & Selected Visit Verification */}
        <div className="lg:col-span-5 space-y-5">
          <Card className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <QrCode className="w-4 h-4 text-indigo-600" />
              <span>Scan QR Code simulé</span>
            </div>
            <div className="flex gap-2">
              <input
                value={qrInput}
                onChange={(e) => setQrInput(e.target.value)}
                placeholder="Ex: INV-2026-105"
                className={`${inputClassName} font-mono`}
              />
              <Button variant="secondary" onClick={handleSimulatedQrScan}>
                Scanner
              </Button>
            </div>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <span className="text-slate-400">Codes démo :</span>
              {domain.invitations
                .filter((i) => i.status === 'Prepared' || i.status === 'Pending Approval')
                .slice(0, 3)
                .map((i) => (
                  <button
                    key={i.id}
                    type="button"
                    onClick={() => setQrInput(i.code)}
                    className="font-mono text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                  >
                    {i.code}
                  </button>
                ))}
            </div>
          </Card>

          {selectedVisit && selectedVisitor ? (
            <Card className="space-y-4 border-indigo-200 dark:border-indigo-800">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-mono text-indigo-600">{selectedVisit.code}</p>
                  <h3 className="text-lg font-bold">
                    {selectedVisitor.firstName} {selectedVisitor.lastName}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedVisitor.organization} · {selectedSite?.name}
                  </p>
                </div>
                <StatusLabel
                  label={selectedVisit.status}
                  tone={getVisitStatusTone(selectedVisit.status)}
                />
              </div>

              {/* Explicit Edge Case Alerts */}
              {activeRestriction && (
                <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 text-xs text-red-800 dark:text-red-200 space-y-2">
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                    <span>Visiteur restreint — Check-in interdit</span>
                  </div>
                  <p>{activeRestriction.reason}</p>
                  <Button variant="danger" size="sm" onClick={handleReportDeniedIncident}>
                    Consigner le refus (Incident)
                  </Button>
                </div>
              )}

              {selectedVisit.status === 'Checked-in' && (
                <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
                  Ce visiteur est déjà enregistré comme présent sur site.
                </div>
              )}

              {selectedVisit.status === 'Pending Approval' && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
                  <span>Approbation en attente avant check-in.</span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate('/app/approvals')}
                  >
                    Voir approbations
                  </Button>
                </div>
              )}

              {siteMismatch && (
                <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <div className="flex items-center gap-2 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Site incorrect : visite prévue sur {selectedSite?.code}</span>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={overrideSite}
                      onChange={(e) => setOverrideSite(e.target.checked)}
                    />
                    <span>Autoriser l’accueil exceptionnel sur ce site</span>
                  </label>
                </div>
              )}

              {selectedHost && selectedHost.availability !== 'Available' && (
                <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs text-slate-700 dark:text-slate-300">
                  Note hôte : {selectedHost.firstName} {selectedHost.lastName} est indiqué(e) «{' '}
                  {selectedHost.availability} ».
                </div>
              )}

              {!activeRestriction &&
                selectedVisit.status !== 'Checked-in' &&
                selectedVisit.status !== 'Pending Approval' && (
                  <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="ci-arrival-time" className={labelClassName}>
                          Heure d’arrivée *
                        </label>
                        <input
                          id="ci-arrival-time"
                          type="time"
                          value={arrivalTime}
                          onChange={(e) => setArrivalTime(e.target.value)}
                          className={`${inputClassName} font-mono`}
                        />
                      </div>
                      <div>
                        <label htmlFor="ci-departure-time" className={labelClassName}>
                          Heure de départ (opt.)
                        </label>
                        <input
                          id="ci-departure-time"
                          type="time"
                          value={departureTime}
                          onChange={(e) => setDepartureTime(e.target.value)}
                          className={`${inputClassName} font-mono`}
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="ci-badge-select" className={labelClassName}>
                        Attribuer un badge ({siteAvailableBadges.length} disponible(s) sur{' '}
                        {selectedSite?.code})
                      </label>
                      <Select
                        id="ci-badge-select"
                        aria-label="Attribuer un badge"
                        value={selectedBadgeId}
                        onChange={(e) => setSelectedBadgeId(e.target.value)}
                      >
                        <option value="">Sans badge</option>
                        {siteAvailableBadges.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.badgeNumber}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <Button
                      variant="primary"
                      size="lg"
                      className="w-full"
                      icon={<UserCheck className="w-4 h-4" />}
                      onClick={handleConfirmCheckIn}
                    >
                      Valider le Check-in
                    </Button>
                  </div>
                )}
            </Card>
          ) : (
            <Card className="text-center py-8 text-xs text-slate-500">
              Sélectionnez une visite attendue ou scannez un code pour démarrer le check-in.
            </Card>
          )}

          {/* Recent check-ins */}
          <Card>
            <h3 className="text-sm font-bold mb-2">Derniers enregistrements</h3>
            <div className="space-y-2 text-xs">
              {recentCheckIns.map((v) => {
                const vis = domain.visitors.find((x) => x.id === v.visitorId);
                return (
                  <div key={v.id} className="flex items-center justify-between py-1">
                    <span className="font-medium">
                      {vis?.firstName} {vis?.lastName}
                    </span>
                    <span className="font-mono text-emerald-700 dark:text-emerald-400">
                      {v.code}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>

      {/* Walk-in Modal */}
      <Modal
        open={walkInOpen}
        onClose={() => setWalkInOpen(false)}
        title="Enregistrement visiteur à pied"
        footer={
          <>
            <Button variant="outline" onClick={() => setWalkInOpen(false)}>
              Annuler
            </Button>
            <Button variant="primary" onClick={handleWalkInSubmit}>
              {wiDepartureTime.trim() ? 'Enregistrer arrivée & départ' : 'Enregistrer l’arrivée'}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Visiteur</span>
            <button
              type="button"
              onClick={() => setWalkInNewVisitor((v) => !v)}
              className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
            >
              {walkInNewVisitor ? 'Sélectionner existant' : '+ Nouveau profil'}
            </button>
          </div>

          {!walkInNewVisitor ? (
            <Select
              aria-label="Sélectionner un visiteur existant"
              value={walkInVisitorId}
              onChange={(e) => setWalkInVisitorId(e.target.value)}
            >
              {domain.visitors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.firstName} {v.lastName}
                  {v.organization ? ` — ${v.organization}` : ''}
                </option>
              ))}
            </Select>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <input
                placeholder="Prénom *"
                aria-label="Prénom *"
                value={wiFirst}
                onChange={(e) => setWiFirst(e.target.value)}
                className={inputClassName}
              />
              <input
                placeholder="Nom *"
                aria-label="Nom *"
                value={wiLast}
                onChange={(e) => setWiLast(e.target.value)}
                className={inputClassName}
              />
              <div className="col-span-2 flex gap-2">
                <Select
                  aria-label="Indicatif pays"
                  value={wiPhoneCode}
                  onChange={(e) => setWiPhoneCode(e.target.value)}
                  className="w-28 shrink-0"
                >
                  {PHONE_COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </Select>
                <input
                  placeholder="Téléphone *"
                  aria-label="Téléphone *"
                  value={wiPhone}
                  onChange={(e) => setWiPhone(e.target.value)}
                  className={inputClassName}
                />
              </div>
              <input
                placeholder="E-mail (optionnel)"
                aria-label="E-mail (optionnel)"
                value={wiEmail}
                onChange={(e) => setWiEmail(e.target.value)}
                className={inputClassName}
              />
              <input
                placeholder="Organisation (optionnel)"
                aria-label="Organisation (optionnel)"
                value={wiOrg}
                onChange={(e) => setWiOrg(e.target.value)}
                className={inputClassName}
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wi-arrival-time" className={labelClassName}>
                Heure d’arrivée *
              </label>
              <input
                id="wi-arrival-time"
                type="time"
                value={wiArrivalTime}
                onChange={(e) => setWiArrivalTime(e.target.value)}
                className={`${inputClassName} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="wi-departure-time" className={labelClassName}>
                Heure de départ (optionnel)
              </label>
              <input
                id="wi-departure-time"
                type="time"
                value={wiDepartureTime}
                onChange={(e) => setWiDepartureTime(e.target.value)}
                className={`${inputClassName} font-mono`}
              />
            </div>
            {wiDepartureTime.trim() && (
              <div className="sm:col-span-2 text-xs text-slate-500 dark:text-slate-400">
                {(() => {
                  const inIso = combineDateAndTimeIso(DEMO_TODAY, wiArrivalTime);
                  const outIso = combineDateAndTimeIso(DEMO_TODAY, wiDepartureTime);
                  const diff = new Date(outIso).getTime() - new Date(inIso).getTime();
                  if (diff < 0) {
                    return (
                      <span className="text-red-600 dark:text-red-400 font-medium">
                        L’heure de départ doit être après l’heure d’arrivée.
                      </span>
                    );
                  }
                  return (
                    <span>
                      Durée réelle calculée :{' '}
                      <strong className="font-mono text-indigo-700 dark:text-indigo-400">
                        {formatDuration(calculateVisitDurationMinutes(inIso, outIso))}
                      </strong>
                    </span>
                  );
                })()}
              </div>
            )}
            <div>
              <label htmlFor="wi-site" className={labelClassName}>
                Site
              </label>
              <Select
                id="wi-site"
                value={wiSiteId}
                onChange={(e) => setWiSiteId(e.target.value)}
              >
                {accessibleSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="wi-host" className={labelClassName}>
                Hôte
              </label>
              <Select
                id="wi-host"
                value={wiHostId}
                onChange={(e) => setWiHostId(e.target.value)}
              >
                {domain.employees.filter((e) => e.isHost).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.firstName} {e.lastName}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="wi-purpose" className={labelClassName}>
                Motif
              </label>
              <Select
                id="wi-purpose"
                value={wiPurposeId}
                onChange={(e) => setWiPurposeId(e.target.value)}
              >
                {domain.visitPurposes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.labelFr}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label htmlFor="wi-badge" className={labelClassName}>
                Badge disponible (optionnel)
              </label>
              <Select
                id="wi-badge"
                value={wiBadgeId}
                onChange={(e) => setWiBadgeId(e.target.value)}
              >
                <option value="">Sans badge</option>
                {domain.badges
                  .filter((b) => b.siteId === wiSiteId && b.status === 'Available')
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.badgeNumber}
                    </option>
                  ))}
              </Select>
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={wiCompliance}
              onChange={(e) => setWiCompliance(e.target.checked)}
            />
            <span>Consignes de sécurité & confidentialité acceptées (validation simulée)</span>
          </label>
        </div>
      </Modal>

      {/* Check-in Success Summary & Badge Print Modal */}
      <Modal
        open={Boolean(summaryVisit)}
        onClose={() => setCheckedInSummaryVisitId(null)}
        title="Check-in confirmé"
      >
        {summaryVisit && summaryVisitor && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-sm">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>
                {summaryVisitor.firstName} {summaryVisitor.lastName} est enregistré(e) sur{' '}
                {summarySite?.name}. L’hôte {summaryHost?.firstName} {summaryHost?.lastName} a été
                notifié (simulation).
              </span>
            </div>
            {summaryBadge && (
              <BadgeCardPrint
                badgeNumber={summaryBadge.badgeNumber}
                visitorName={`${summaryVisitor.firstName} ${summaryVisitor.lastName}`}
                organization={summaryVisitor.organization}
                hostName={`${summaryHost?.firstName || ''} ${summaryHost?.lastName || ''}`}
                siteName={summarySite?.code || ''}
                dateLabel={summaryVisit.scheduledDate}
                qrValue={`AYO-BADGE-${summaryBadge.badgeNumber}-${summaryVisit.code}`}
                template={
                  domain.badgeTemplates.find((t) => t.id === summaryBadge.templateId) ||
                  domain.badgeTemplates[0]
                }
              />
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}
