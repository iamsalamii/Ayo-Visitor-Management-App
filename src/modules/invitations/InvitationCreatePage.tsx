import React, { useMemo, useState } from 'react';
import { CheckCircle2, QrCode, UserPlus } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PHONE_COUNTRY_CODES } from '../../core/localization/i18n';
import { useAppStore } from '../../core/state/useAppStore';
import { DEMO_TODAY } from '../../data/seed/seedData';
import { usePermissions } from '../../shared/hooks/usePermissions';
import {
  Button,
  Card,
  PageHeader,
  Select,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

export function InvitationCreatePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { accessibleSites } = usePermissions();
  const domain = useAppStore((s) => s.domain);
  const activeSiteId = useAppStore((s) => s.activeSiteId);
  const createVisitor = useAppStore((s) => s.createVisitor);
  const createInvitationAndVisit = useAppStore((s) => s.createInvitationAndVisit);
  const pushToast = useAppStore((s) => s.pushToast);

  const initialVisitorId = searchParams.get('visitorId') || domain.visitors[0]?.id || '';
  const initialTemplate = searchParams.get('template') || 'Accueil Client Standard';
  const defaultSiteId =
    activeSiteId !== 'all' ? activeSiteId : accessibleSites[0]?.id || domain.sites[0]?.id || '';

  const [createInlineVisitor, setCreateInlineVisitor] = useState(false);
  const [visitorId, setVisitorId] = useState(initialVisitorId);
  const [newVisFirst, setNewVisFirst] = useState('');
  const [newVisLast, setNewVisLast] = useState('');
  const [newVisPhoneCode, setNewVisPhoneCode] = useState('+33');
  const [newVisPhone, setNewVisPhone] = useState('');
  const [newVisEmail, setNewVisEmail] = useState('');
  const [newVisOrg, setNewVisOrg] = useState('');

  const [siteId, setSiteId] = useState(defaultSiteId);
  const [buildingId, setBuildingId] = useState(
    domain.buildings.find((b) => b.siteId === defaultSiteId)?.id || ''
  );
  const [selectedZones, setSelectedZones] = useState<string[]>([]);
  const [hostEmployeeId, setHostEmployeeId] = useState(
    domain.employees.find((e) => e.isHost)?.id || ''
  );
  const [purposeId, setPurposeId] = useState(domain.visitPurposes[0]?.id || 'pur-meeting');
  const [scheduledDate, setScheduledDate] = useState(DEMO_TODAY);
  const [scheduledTime, setScheduledTime] = useState('14:00');
  const [durationMinutes, setDurationMinutes] = useState(60);
  const [instructions, setInstructions] = useState(
    'Présentez ce QR code de démonstration à votre arrivée à la réception ou sur la borne Kiosk.'
  );
  const [requireCompliance, setRequireCompliance] = useState(true);
  const [requireSafety, setRequireSafety] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const siteBuildings = useMemo(
    () => domain.buildings.filter((b) => b.siteId === siteId),
    [domain.buildings, siteId]
  );

  const siteZones = useMemo(() => {
    const bIds = new Set(siteBuildings.map((b) => b.id));
    const fIds = new Set(domain.floors.filter((f) => bIds.has(f.buildingId)).map((f) => f.id));
    return domain.zones.filter((z) => fIds.has(z.floorId));
  }, [siteBuildings, domain.floors, domain.zones]);

  const selectedVisitor = domain.visitors.find((v) => v.id === visitorId);
  const selectedSite = domain.sites.find((s) => s.id === siteId);
  const selectedHost = domain.employees.find((e) => e.id === hostEmployeeId);

  const handleSubmit = (asDraft: boolean) => {
    setError(null);
    let targetVisitorId = visitorId;

    if (createInlineVisitor) {
      if (!newVisFirst.trim() || !newVisLast.trim() || !newVisPhone.trim()) {
        setError('Renseignez le prénom, le nom et le numéro de téléphone du visiteur.');
        return;
      }
      const visRes = createVisitor({
        firstName: newVisFirst.trim(),
        lastName: newVisLast.trim(),
        email: newVisEmail.trim(),
        phoneCountryCode: newVisPhoneCode,
        phone: newVisPhone.trim(),
        organization: newVisOrg.trim(),
        jobTitle: '',
        visitorTypeId: 'vt-client',
        status: 'Active',
        preferredLanguage: 'fr',
      });
      if (!visRes.ok || !visRes.data) {
        setError(visRes.error || 'Erreur création visiteur.');
        return;
      }
      targetVisitorId = visRes.data.id;
    }

    if (!targetVisitorId || !hostEmployeeId || !siteId) {
      setError('Sélectionnez un visiteur, un hôte et un site.');
      return;
    }

    const res = createInvitationAndVisit({
      visitorId: targetVisitorId,
      hostEmployeeId,
      siteId,
      buildingId: buildingId || siteBuildings[0]?.id || '',
      allowedZoneIds: selectedZones.length > 0 ? selectedZones : siteZones.slice(0, 1).map((z) => z.id),
      purposeId,
      scheduledDate,
      scheduledTime,
      durationMinutes,
      instructions,
      requireCompliance,
      requireSafetyBriefing: requireSafety,
      templateName: initialTemplate,
      saveAsDraft: asDraft,
    });

    if (!res.ok || !res.data) {
      setError(res.error || 'Création impossible.');
      return;
    }

    pushToast({
      type: 'success',
      title: asDraft ? 'Brouillon enregistré' : 'Invitation préparée',
      description: `Code ${res.data.invitation.code} généré localement (${res.data.invitation.status}).`,
    });
    navigate(`/app/invitations/${res.data.invitation.id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Créer une invitation"
        subtitle="Préparez une invitation avec QR code de démonstration et workflow d’approbation automatique."
        actions={
          <Button variant="outline" onClick={() => navigate('/app/invitations')}>
            Annuler
          </Button>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <Card className="lg:col-span-8 space-y-5">
          {/* Visitor selection or inline creation */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">1. Visiteur</h2>
              <button
                type="button"
                onClick={() => setCreateInlineVisitor((v) => !v)}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                {createInlineVisitor ? 'Choisir un visiteur existant' : 'Créer un nouveau visiteur'}
              </button>
            </div>

            {!createInlineVisitor ? (
              <div>
                <label htmlFor="inv-visitor" className={labelClassName}>
                  Visiteur *
                </label>
                <Select
                  id="inv-visitor"
                  value={visitorId}
                  onChange={(e) => setVisitorId(e.target.value)}
                >
                  {domain.visitors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.firstName} {v.lastName}
                      {v.organization ? ` — ${v.organization}` : ''} ({v.status})
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800">
                <input
                  placeholder="Prénom *"
                  aria-label="Prénom *"
                  value={newVisFirst}
                  onChange={(e) => setNewVisFirst(e.target.value)}
                  className={inputClassName}
                />
                <input
                  placeholder="Nom *"
                  aria-label="Nom *"
                  value={newVisLast}
                  onChange={(e) => setNewVisLast(e.target.value)}
                  className={inputClassName}
                />
                <div className="sm:col-span-2 flex gap-2">
                  <Select
                    aria-label="Indicatif pays"
                    value={newVisPhoneCode}
                    onChange={(e) => setNewVisPhoneCode(e.target.value)}
                    className="w-28 shrink-0"
                  >
                    {PHONE_COUNTRY_CODES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </Select>
                  <input
                    placeholder="Numéro de téléphone *"
                    aria-label="Numéro de téléphone *"
                    value={newVisPhone}
                    onChange={(e) => setNewVisPhone(e.target.value)}
                    className={inputClassName}
                  />
                </div>
                <input
                  placeholder="E-mail (optionnel)"
                  aria-label="E-mail (optionnel)"
                  value={newVisEmail}
                  onChange={(e) => setNewVisEmail(e.target.value)}
                  className={inputClassName}
                />
                <input
                  placeholder="Organisation (optionnel)"
                  aria-label="Organisation (optionnel)"
                  value={newVisOrg}
                  onChange={(e) => setNewVisOrg(e.target.value)}
                  className={inputClassName}
                />
              </div>
            )}
          </div>

          {/* Site, Building, Host */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800">
            <div>
              <label htmlFor="inv-site" className={labelClassName}>
                Site *
              </label>
              <Select
                id="inv-site"
                value={siteId}
                onChange={(e) => {
                  const nextSite = e.target.value;
                  setSiteId(nextSite);
                  const b = domain.buildings.find((x) => x.siteId === nextSite);
                  setBuildingId(b?.id || '');
                  setSelectedZones([]);
                }}
              >
                {accessibleSites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="inv-bld" className={labelClassName}>
                Bâtiment
              </label>
              <Select
                id="inv-bld"
                value={buildingId}
                onChange={(e) => setBuildingId(e.target.value)}
              >
                {siteBuildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="inv-host" className={labelClassName}>
                Hôte *
              </label>
              <Select
                id="inv-host"
                value={hostEmployeeId}
                onChange={(e) => setHostEmployeeId(e.target.value)}
              >
                {domain.employees.filter((e) => e.isHost).map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.firstName} {e.lastName} ({e.roleTitle})
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label htmlFor="inv-purpose" className={labelClassName}>
                Motif de la visite
              </label>
              <Select
                id="inv-purpose"
                value={purposeId}
                onChange={(e) => setPurposeId(e.target.value)}
              >
                {domain.visitPurposes.filter((p) => p.active).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.labelFr}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {/* Date & Time */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="inv-date" className={labelClassName}>
                Date prévue
              </label>
              <input
                id="inv-date"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label htmlFor="inv-time" className={labelClassName}>
                Heure prévue
              </label>
              <input
                id="inv-time"
                type="time"
                value={scheduledTime}
                onChange={(e) => setScheduledTime(e.target.value)}
                className={inputClassName}
              />
            </div>
            <div>
              <label htmlFor="inv-dur" className={labelClassName}>
                Durée (minutes)
              </label>
              <input
                id="inv-dur"
                type="number"
                min={15}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                className={inputClassName}
              />
            </div>
          </div>

          {/* Zones */}
          <div>
            <p className={labelClassName}>Zones autorisées</p>
            <div className="flex flex-wrap gap-2">
              {siteZones.map((z) => {
                const active = selectedZones.includes(z.id);
                return (
                  <button
                    key={z.id}
                    type="button"
                    onClick={() =>
                      setSelectedZones((prev) =>
                        prev.includes(z.id) ? prev.filter((x) => x !== z.id) : [...prev, z.id]
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-indigo-700 text-white border-indigo-700'
                        : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                    }`}
                  >
                    {z.name} ({z.accessLevel})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Instructions & Compliance */}
          <div>
            <label htmlFor="inv-inst" className={labelClassName}>
              Instructions d’accueil
            </label>
            <textarea
              id="inv-inst"
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className={inputClassName}
            />
          </div>

          <div className="flex flex-wrap gap-5 text-xs">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireCompliance}
                onChange={(e) => setRequireCompliance(e.target.checked)}
              />
              <span>Signature conformité / NDA requise</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireSafety}
                onChange={(e) => setRequireSafety(e.target.checked)}
              />
              <span>Briefing sécurité requis</span>
            </label>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
              {error}
            </p>
          )}

          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap justify-end gap-3">
            <Button variant="outline" onClick={() => handleSubmit(true)}>
              Enregistrer en brouillon
            </Button>
            <Button
              variant="primary"
              icon={<CheckCircle2 className="w-4 h-4" />}
              onClick={() => handleSubmit(false)}
            >
              Préparer l’invitation
            </Button>
          </div>
        </Card>

        {/* Live Preview Panel */}
        <Card className="lg:col-span-4 space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-400">
            <QrCode className="w-4 h-4" />
            <span>Prévisualisation locale</span>
          </div>
          <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 space-y-3 text-sm">
            <p className="font-bold text-slate-900 dark:text-white">
              {createInlineVisitor
                ? `${newVisFirst || 'Prénom'} ${newVisLast || 'Nom'}`
                : `${selectedVisitor?.firstName || ''} ${selectedVisitor?.lastName || ''}`}
            </p>
            <p className="text-xs text-slate-500">
              Site : <strong className="text-slate-800 dark:text-slate-200">{selectedSite?.name}</strong>
            </p>
            <p className="text-xs text-slate-500">
              Hôte :{' '}
              <strong className="text-slate-800 dark:text-slate-200">
                {selectedHost?.firstName} {selectedHost?.lastName}
              </strong>
            </p>
            <p className="text-xs font-mono text-slate-500">
              {scheduledDate} à {scheduledTime} ({durationMinutes} min)
            </p>
            <div className="pt-3 flex justify-center">
              <div className="p-2 bg-white rounded-xl border border-slate-200">
                <QRCodeSVG
                  value={`AYO-PREVIEW-${scheduledDate}-${scheduledTime}`}
                  size={104}
                />
              </div>
            </div>
            <p className="text-[11px] text-center text-slate-400">
              Invitation préparée localement — aucun e-mail réel envoyé.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
