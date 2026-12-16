import { useMemo, useState } from 'react';
import { CheckCircle2, ChevronDown, Clock, UserPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  calculateVisitDurationMinutes,
  combineDateAndTimeIso,
  formatDuration,
  getCurrentTimeHm,
} from '../../core/domain/stateMachines';
import { PHONE_COUNTRY_CODES } from '../../core/localization/i18n';
import { Visitor } from '../../core/domain/types';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import { executeVisitorAndOptionalWalkIn } from './visitorWalkInFlow';
import {
  Button,
  Card,
  PageHeader,
  Select,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function VisitorCreateWizardPage() {
  const navigate = useNavigate();
  const { accessibleSites } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const createVisitorAsync = useAppStore((s) => s.createVisitorAsync);
  const createWalkInVisitAsync = useAppStore((s) => s.createWalkInVisitAsync);
  const pushToast = useAppStore((s) => s.pushToast);

  const defaultSiteId =
    activeSiteId !== 'all' ? activeSiteId : accessibleSites[0]?.id || domain.sites[0]?.id || '';

  // Required fields only
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [phoneCountryCode, setPhoneCountryCode] = useState('+33');
  const [phone, setPhone] = useState('');

  // Simple arrival & departure tracking for walk-in ("visiteur à pied")
  const [recordVisitNow, setRecordVisitNow] = useState(true);
  const [arrivalTime, setArrivalTime] = useState(() => getCurrentTimeHm());
  const [departureTime, setDepartureTime] = useState('');
  const [siteId, setSiteId] = useState(defaultSiteId);
  const [hostEmployeeId, setHostEmployeeId] = useState(
    domain.employees.find((e) => e.isHost)?.id || ''
  );

  // Optional details collapsed by default so screen stays clean & easy
  const [showOptional, setShowOptional] = useState(false);
  const [email, setEmail] = useState('');
  const [organization, setOrganization] = useState('');
  const [jobTitle, setJobTitle] = useState('');
  const [purposeId, setPurposeId] = useState(domain.visitPurposes[0]?.id || 'purp-meet');
  const [visitorTypeId, setVisitorTypeId] = useState(domain.visitorTypes[0]?.id || 'vt-client');
  const [badgeId, setBadgeId] = useState('');
  const [documentType, setDocumentType] = useState<
    'NONE' | 'COMPANY_CARD' | 'ID_CARD' | 'PASSPORT' | 'DRIVER_LICENSE'
  >('NONE');
  const [documentRef, setDocumentRef] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createdVisitor, setCreatedVisitor] = useState<Visitor | null>(null);

  const availableBadges = useMemo(
    () => domain.badges.filter((b) => b.siteId === siteId && b.status === 'Available'),
    [domain.badges, siteId]
  );

  const timeValidation = useMemo(() => {
    if (!recordVisitNow || !departureTime.trim()) return { valid: true, durationLabel: '' };
    const inIso = combineDateAndTimeIso(DEMO_TODAY, arrivalTime);
    const outIso = combineDateAndTimeIso(DEMO_TODAY, departureTime);
    if (new Date(outIso).getTime() < new Date(inIso).getTime()) {
      return {
        valid: false,
        durationLabel: 'Sortie avant l’arrivée',
      };
    }
    const mins = calculateVisitDurationMinutes(inIso, outIso);
    return {
      valid: true,
      durationLabel: formatDuration(mins),
    };
  }, [recordVisitNow, arrivalTime, departureTime]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setError(null);

    if (!firstName.trim() || !lastName.trim() || !phone.trim()) {
      setError('Merci de renseigner le prénom, le nom et le numéro de téléphone.');
      return;
    }
    if (email.trim() && !email.includes('@')) {
      setError('Le format de l’e-mail saisi semble invalide (ou laissez le champ vide).');
      return;
    }
    if (recordVisitNow && !timeValidation.valid) {
      setError('L’heure de départ ne peut pas être antérieure à l’heure d’arrivée.');
      return;
    }

    setIsSubmitting(true);
    try {
      const bld = domain.buildings.find((b) => b.siteId === siteId);
      const flowRes = await executeVisitorAndOptionalWalkIn({
        visitorPayload: {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phoneCountryCode,
          phone: phone.trim(),
          organization: organization.trim(),
          jobTitle: jobTitle.trim(),
          visitorTypeId,
          documentType,
          documentRef: documentRef.trim() || undefined,
          status: 'Active',
          preferredLanguage: 'fr',
        },
        recordVisitNow,
        existingCreatedVisitor: createdVisitor,
        createVisitor: createVisitorAsync,
        createWalkInVisit: createWalkInVisitAsync,
        buildWalkInPayload: (definitiveVisitorId) => ({
          visitorId: definitiveVisitorId,
          hostEmployeeId: hostEmployeeId || domain.employees.find((emp) => emp.isHost)?.id || '',
          siteId,
          buildingId: bld?.id || '',
          purposeId,
          durationMinutes: 60,
          checkInTime: arrivalTime,
          checkOutTime: departureTime.trim() || undefined,
          badgeId: !departureTime.trim() && badgeId ? badgeId : undefined,
          complianceAccepted: true,
          safetyAccepted: true,
          immediateCheckIn: true,
          notes: 'Enregistrement rapide visiteur à pied.',
        }),
      });

      if (!flowRes.ok || !flowRes.visitor) {
        if (flowRes.partialFailure && flowRes.visitor) {
          setCreatedVisitor(flowRes.visitor);
          setError(
            `${flowRes.error} Le visiteur (${flowRes.visitor.firstName} ${flowRes.visitor.lastName}) est bien enregistré ; vous pouvez réessayer l’enregistrement du passage sans créer de doublon.`
          );
          pushToast({
            type: 'warning',
            title: 'Visiteur enregistré, passage échoué',
            description: flowRes.error,
          });
        } else {
          setError(flowRes.error || 'Erreur lors de l’enregistrement du visiteur.');
        }
        return;
      }

      if (recordVisitNow && flowRes.visit) {
        pushToast({
          type: 'success',
          title: departureTime.trim()
            ? 'Visiteur et passage complet enregistrés'
            : 'Visiteur enregistré comme présent',
          description: departureTime.trim()
            ? `${flowRes.visitor.firstName} ${flowRes.visitor.lastName} · ${arrivalTime} → ${departureTime} (${timeValidation.durationLabel})`
            : `${flowRes.visitor.firstName} ${flowRes.visitor.lastName} · Arrivée à ${arrivalTime}`,
        });
      } else {
        pushToast({
          type: 'success',
          title: 'Fiche visiteur enregistrée',
          description: `${flowRes.visitor.firstName} ${flowRes.visitor.lastName} a été ajouté(e) au répertoire.`,
        });
      }

      navigate(`/app/visitors/${flowRes.visitor.id}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <PageHeader
        title="Nouveau visiteur"
        subtitle="Remplissez simplement le nom, le téléphone et les horaires de passage. Tout le reste est optionnel."
        actions={
          <Button variant="outline" onClick={() => navigate('/app/visitors')}>
            Annuler
          </Button>
        }
      />

      <form onSubmit={handleSave}>
        <Card className="p-6 space-y-6">
          {/* 1. Identité essentielle */}
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Identité du visiteur
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="wiz-fname" className={labelClassName}>
                  Prénom *
                </label>
                <input
                  id="wiz-fname"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className={inputClassName}
                  placeholder="Ex: Julien"
                />
              </div>
              <div>
                <label htmlFor="wiz-lname" className={labelClassName}>
                  Nom *
                </label>
                <input
                  id="wiz-lname"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className={inputClassName}
                  placeholder="Ex: Bernard"
                />
              </div>
            </div>

            <div>
              <label htmlFor="wiz-phone" className={labelClassName}>
                Numéro de téléphone *
              </label>
              <div className="flex gap-2">
                <Select
                  aria-label="Indicatif pays"
                  value={phoneCountryCode}
                  onChange={(e) => setPhoneCountryCode(e.target.value)}
                  className="w-28 shrink-0"
                >
                  {PHONE_COUNTRY_CODES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code}
                    </option>
                  ))}
                </Select>
                <input
                  id="wiz-phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputClassName}
                  placeholder="Ex: 6 12 34 56 78"
                />
              </div>
            </div>
          </div>

          {/* 2. Passage / Horaires (directement prévu pour visiteur à pied) */}
          <div className="pt-5 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Horaires de visite (aujourd’hui)
                </h2>
              </div>

              <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setRecordVisitNow(true)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    recordVisitNow
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Enregistrer le passage
                </button>
                <button
                  type="button"
                  onClick={() => setRecordVisitNow(false)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                    !recordVisitNow
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Fiche seule
                </button>
              </div>
            </div>

            {recordVisitNow ? (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="wiz-arrival" className={labelClassName}>
                      Heure d’arrivée *
                    </label>
                    <input
                      id="wiz-arrival"
                      type="time"
                      value={arrivalTime}
                      onChange={(e) => setArrivalTime(e.target.value)}
                      className={`${inputClassName} font-mono`}
                    />
                  </div>
                  <div>
                    <label htmlFor="wiz-departure" className={labelClassName}>
                      Heure de départ (optionnel)
                    </label>
                    <input
                      id="wiz-departure"
                      type="time"
                      value={departureTime}
                      onChange={(e) => setDepartureTime(e.target.value)}
                      className={`${inputClassName} font-mono`}
                    />
                  </div>
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {departureTime.trim() ? (
                    timeValidation.valid ? (
                      <span>
                        Visite enregistrée comme terminée — durée réelle :{' '}
                        <strong className="font-mono text-indigo-700 dark:text-indigo-400">
                          {timeValidation.durationLabel}
                        </strong>
                      </span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400 font-medium">
                        L’heure de départ doit être après l’heure d’arrivée.
                      </span>
                    )
                  ) : (
                    'Laissez l’heure de départ vide si le visiteur est encore sur place, ou saisissez-la s’il repart tout de suite.'
                  )}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="wiz-site" className={labelClassName}>
                      Site
                    </label>
                    <Select id="wiz-site" value={siteId} onChange={(e) => setSiteId(e.target.value)}>
                      {accessibleSites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label htmlFor="wiz-host" className={labelClassName}>
                      Personne rencontrée (hôte)
                    </label>
                    <Select
                      id="wiz-host"
                      value={hostEmployeeId}
                      onChange={(e) => setHostEmployeeId(e.target.value)}
                    >
                      {domain.employees
                        .filter((emp) => emp.isHost)
                        .map((emp) => (
                          <option key={emp.id} value={emp.id}>
                            {emp.firstName} {emp.lastName}
                          </option>
                        ))}
                    </Select>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Seule la fiche contact du visiteur sera enregistrée pour un accueil ultérieur.
              </p>
            )}
          </div>

          {/* 3. Détails complémentaires repliés par défaut */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              aria-expanded={showOptional}
              className="flex items-center justify-between w-full text-left text-sm font-semibold text-slate-700 dark:text-slate-300 hover:text-indigo-700 dark:hover:text-indigo-400 cursor-pointer"
            >
              <span>Plus d’informations (optionnel : entreprise, e-mail, badge...)</span>
              <ChevronDown
                className={`w-4 h-4 transition-transform ${showOptional ? 'rotate-180' : ''}`}
              />
            </button>

            {showOptional && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4">
                <div>
                  <label htmlFor="wiz-org" className={labelClassName}>
                    Entreprise / Société
                  </label>
                  <input
                    id="wiz-org"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    className={inputClassName}
                    placeholder="Ex: Horizon Consulting"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-email" className={labelClassName}>
                    E-mail
                  </label>
                  <input
                    id="wiz-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClassName}
                    placeholder="nom@entreprise.fr"
                  />
                </div>
                <div>
                  <label htmlFor="wiz-type" className={labelClassName}>
                    Catégorie
                  </label>
                  <Select
                    id="wiz-type"
                    value={visitorTypeId}
                    onChange={(e) => setVisitorTypeId(e.target.value)}
                  >
                    {domain.visitorTypes
                      .filter((v) => v.active)
                      .map((vt) => (
                        <option key={vt.id} value={vt.id}>
                          {vt.labelFr}
                        </option>
                      ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="wiz-purpose" className={labelClassName}>
                    Motif
                  </label>
                  <Select
                    id="wiz-purpose"
                    value={purposeId}
                    onChange={(e) => setPurposeId(e.target.value)}
                  >
                    {domain.visitPurposes
                      .filter((p) => p.active)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.labelFr}
                        </option>
                      ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="wiz-job" className={labelClassName}>
                    Fonction
                  </label>
                  <input
                    id="wiz-job"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                    className={inputClassName}
                    placeholder="Ex: Technicien"
                  />
                </div>
                {recordVisitNow && !departureTime.trim() && (
                  <div>
                    <label htmlFor="wiz-badge" className={labelClassName}>
                      Attribuer un badge ({availableBadges.length} dispo)
                    </label>
                    <Select
                      id="wiz-badge"
                      value={badgeId}
                      onChange={(e) => setBadgeId(e.target.value)}
                    >
                      <option value="">Sans badge</option>
                      {availableBadges.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.badgeNumber}
                        </option>
                      ))}
                    </Select>
                  </div>
                )}
                <div>
                  <label htmlFor="wiz-doctype" className={labelClassName}>
                    Pièce d’identité
                  </label>
                  <Select
                    id="wiz-doctype"
                    value={documentType}
                    onChange={(e) => setDocumentType(e.target.value as typeof documentType)}
                  >
                    <option value="NONE">Aucune</option>
                    <option value="COMPANY_CARD">Badge professionnel</option>
                    <option value="ID_CARD">Pièce d’identité</option>
                    <option value="PASSPORT">Passeport</option>
                    <option value="DRIVER_LICENSE">Permis de conduire</option>
                  </Select>
                </div>
                {documentType !== 'NONE' && (
                  <div>
                    <label htmlFor="wiz-docref" className={labelClassName}>
                      Référence document
                    </label>
                    <input
                      id="wiz-docref"
                      value={documentRef}
                      onChange={(e) => setDocumentRef(e.target.value)}
                      className={inputClassName}
                      placeholder="Ex: DOC-4501"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-end gap-3">
            <Button type="button" variant="outline" onClick={() => navigate('/app/visitors')}>
              Annuler
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="lg"
              disabled={isSubmitting}
              icon={<CheckCircle2 className="w-4 h-4" />}
            >
              {recordVisitNow && departureTime.trim()
                ? 'Enregistrer arrivée & départ'
                : recordVisitNow
                ? 'Enregistrer l’arrivée'
                : 'Enregistrer le visiteur'}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
