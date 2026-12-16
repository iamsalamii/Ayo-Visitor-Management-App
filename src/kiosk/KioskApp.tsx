import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CheckCircle2,
  Globe,
  HelpCircle,
  QrCode,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { PHONE_COUNTRY_CODES, t } from '../core/localization/i18n';
import { useAppStore } from '../core/state/useAppStore';
import { ApiError, ayoApi } from '../services/api/apiClient';
import { DEMO_TODAY } from '../data/seed/seedData';
import { BrandLogo } from '../shared/components/BrandLogo';
import { Button, Select } from '../shared/components/UI';
import kioskReceptionHeroImg from '../assets/images/kiosk_reception_hero_1794768531359.jpg';

interface KioskDraft {
  firstName: string;
  lastName: string;
  email: string;
  phoneCountryCode: string;
  phone: string;
  organization: string;
  hostEmployeeId: string;
  purposeId: string;
  complianceAccepted: boolean;
  invitationCode: string;
  resultStatus?: 'checked-in' | 'pending-reception' | 'assistance';
  resultCode?: string;
  resultMessage?: string;
}

const INITIAL_DRAFT: KioskDraft = {
  firstName: '',
  lastName: '',
  email: '',
  phoneCountryCode: '+33',
  phone: '',
  organization: '',
  hostEmployeeId: '',
  purposeId: '',
  complianceAccepted: false,
  invitationCode: '',
};

export function KioskApp() {
  const navigate = useNavigate();
  const location = useLocation();
  const domain = useAppStore((s) => s.domain);
  const kioskSiteId = useAppStore((s) => s.kioskSiteId);
  const setKioskSiteId = useAppStore((s) => s.setKioskSiteId);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);
  const submitKioskRegistration = useAppStore((s) => s.submitKioskRegistration);
  const performCheckIn = useAppStore((s) => s.performCheckIn);
  const pushToast = useAppStore((s) => s.pushToast);

  const [draft, setDraft] = useState<KioskDraft>({
    ...INITIAL_DRAFT,
    hostEmployeeId: domain.employees.find((e) => e.isHost)?.id || '',
    purposeId: domain.visitPurposes[0]?.id || '',
  });
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
  );

  const currentSite = domain.sites.find((s) => s.id === kioskSiteId) || domain.sites[0];
  const siteHosts = useMemo(
    () => domain.employees.filter((e) => e.isHost && e.status === 'Active'),
    [domain.employees]
  );

  // Clock tick
  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }));
    }, 15000);
    return () => clearInterval(id);
  }, []);

  // Inactivity auto-reset (60s when not on home screen)
  useEffect(() => {
    if (location.pathname === '/kiosk' || location.pathname === '/kiosk/') return;
    let timer = setTimeout(() => {
      setDraft({
        ...INITIAL_DRAFT,
        hostEmployeeId: domain.employees.find((e) => e.isHost)?.id || '',
        purposeId: domain.visitPurposes[0]?.id || '',
      });
      navigate('/kiosk');
    }, 60000);

    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        navigate('/kiosk');
      }, 60000);
    };

    window.addEventListener('pointerdown', resetTimer);
    window.addEventListener('keydown', resetTimer);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', resetTimer);
      window.removeEventListener('keydown', resetTimer);
    };
  }, [location.pathname, navigate, domain.employees, domain.visitPurposes]);

  const resetAndHome = () => {
    setError(null);
    setDraft({
      ...INITIAL_DRAFT,
      hostEmployeeId: domain.employees.find((e) => e.isHost)?.id || '',
      purposeId: domain.visitPurposes[0]?.id || '',
    });
    navigate('/kiosk');
  };

  const handleRequestAssistance = async () => {
    try {
      await ayoApi.kioskAssistance(currentSite.id);
    } catch {
      // Continue showing front-desk guidance even if offline
    }
    setDraft((d) => ({
      ...d,
      resultStatus: 'assistance',
      resultMessage:
        language === 'fr'
          ? 'Un agent d’accueil a été alerté. Veuillez patienter quelques instants à la réception.'
          : 'A front-desk receptionist has been notified. Please wait briefly at reception.',
    }));
    pushToast({
      type: 'info',
      title: 'Assistance Kiosk demandée',
      description: `Borne ${currentSite.code}`,
    });
    navigate('/kiosk/confirmation');
  };

  const handleVerifyInvitation = async () => {
    setError(null);
    const rawCode = draft.invitationCode.trim();
    const code = rawCode.toLowerCase();
    if (!code) {
      setError(language === 'fr' ? 'Veuillez saisir votre code invitation.' : 'Please enter your invitation code.');
      return;
    }
    try {
      const apiRes = await ayoApi.kioskVerifyCode(currentSite.id, rawCode);
      if (apiRes.status === 'valid') {
        navigate('/kiosk/compliance?mode=invitation');
        return;
      }
      setDraft((d) => ({
        ...d,
        resultStatus: apiRes.status,
        resultCode: apiRes.invitationCode,
        resultMessage: apiRes.message,
      }));
      navigate('/kiosk/confirmation');
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        return;
      }
    }
    const inv = domain.invitations.find(
      (i) => i.code.toLowerCase() === code || i.qrToken.toLowerCase() === code
    );
    if (!inv) {
      setError(
        language === 'fr'
          ? 'Code non reconnu. Vérifiez votre invitation ou demandez l’assistance accueil.'
          : 'Code not recognized. Check your code or request front-desk assistance.'
      );
      return;
    }
    if (inv.status === 'Cancelled' || inv.status === 'Rejected' || inv.status === 'Expired') {
      setDraft((d) => ({
        ...d,
        resultStatus: 'assistance',
        resultMessage: `Cette invitation est "${inv.status}". Veuillez vous rapprocher de l’accueil.`,
      }));
      navigate('/kiosk/confirmation');
      return;
    }
    if (inv.status === 'Pending Approval') {
      setDraft((d) => ({
        ...d,
        resultStatus: 'pending-reception',
        resultCode: inv.code,
        resultMessage:
          language === 'fr'
            ? 'Votre invitation est en attente d’approbation. L’équipe réception va finaliser votre accueil.'
            : 'Your invitation is awaiting approval. Front desk will complete your check-in.',
      }));
      navigate('/kiosk/confirmation');
      return;
    }
    navigate('/kiosk/compliance?mode=invitation');
  };

  const handleCompleteInvitationCheckIn = async () => {
    try {
      const apiRes = await ayoApi.kioskCheckIn(currentSite.id, draft.invitationCode.trim());
      setDraft((d) => ({
        ...d,
        resultStatus: apiRes.status as any,
        resultCode: apiRes.visitCode,
        resultMessage: apiRes.message,
      }));
      navigate('/kiosk/confirmation');
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        setDraft((d) => ({
          ...d,
          resultStatus: 'assistance',
          resultMessage: err.message,
        }));
        navigate('/kiosk/confirmation');
        return;
      }
    }
    const inv = domain.invitations.find(
      (i) =>
        i.code.toLowerCase() === draft.invitationCode.trim().toLowerCase() ||
        i.qrToken.toLowerCase() === draft.invitationCode.trim().toLowerCase()
    );
    const visit = inv ? domain.visits.find((v) => v.invitationId === inv.id) : undefined;
    if (!inv || !visit) {
      setError('Visite introuvable.');
      return;
    }
    const availableBadge = domain.badges.find(
      (b) => b.siteId === visit.siteId && b.status === 'Available'
    );
    const res = performCheckIn({
      visitId: visit.id,
      badgeId: availableBadge?.id,
      overrideSiteMismatch: true,
      complianceAccepted: true,
      safetyAccepted: true,
    });
    if (!res.ok) {
      setDraft((d) => ({
        ...d,
        resultStatus: 'assistance',
        resultMessage: res.error || 'Intervention de la réception requise.',
      }));
    } else {
      setDraft((d) => ({
        ...d,
        resultStatus: 'checked-in',
        resultCode: visit.code,
        resultMessage:
          language === 'fr'
            ? `Enregistrement terminé. Votre hôte a été notifié (simulation).${
                availableBadge ? ` Badge préparé : ${availableBadge.badgeNumber}.` : ''
              }`
            : `Check-in complete. Your host has been notified (simulation).`,
      }));
    }
    navigate('/kiosk/confirmation');
  };

  const handleCompleteNewRegistration = async () => {
    try {
      const apiRes = await ayoApi.kioskRegister({
        siteId: currentSite.id,
        firstName: draft.firstName,
        lastName: draft.lastName,
        email: draft.email,
        phoneCountryCode: draft.phoneCountryCode,
        phone: draft.phone,
        organization: draft.organization,
        hostEmployeeId: draft.hostEmployeeId,
        purposeId: draft.purposeId,
        complianceAccepted: draft.complianceAccepted,
      });
      setDraft((d) => ({
        ...d,
        resultStatus: apiRes.status as any,
        resultCode: apiRes.visitCode,
        resultMessage: apiRes.message,
      }));
      navigate('/kiosk/confirmation');
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        setDraft((d) => ({
          ...d,
          resultStatus: 'assistance',
          resultMessage: err.message,
        }));
        navigate('/kiosk/confirmation');
        return;
      }
    }
    const res = submitKioskRegistration({
      siteId: currentSite.id,
      firstName: draft.firstName,
      lastName: draft.lastName,
      email: draft.email,
      phoneCountryCode: draft.phoneCountryCode,
      phone: draft.phone,
      organization: draft.organization,
      hostEmployeeId: draft.hostEmployeeId,
      purposeId: draft.purposeId,
      complianceAccepted: draft.complianceAccepted,
    });
    if (!res.ok) {
      setDraft((d) => ({
        ...d,
        resultStatus: 'assistance',
        resultMessage:
          language === 'fr'
            ? 'Merci de vous adresser au comptoir d’accueil pour finaliser votre enregistrement.'
            : 'Please proceed to the reception desk to complete your registration.',
      }));
    } else {
      setDraft((d) => ({
        ...d,
        resultStatus: 'pending-reception',
        resultCode: res.data?.code,
        resultMessage:
          language === 'fr'
            ? 'Votre demande d’enregistrement a été transmise à votre hôte et à la réception.'
            : 'Your registration request has been forwarded to your host and front desk.',
      }));
    }
    navigate('/kiosk/confirmation');
  };

  const isHome = location.pathname === '/kiosk' || location.pathname === '/kiosk/';

  return (
    <div className="min-h-screen bg-[#F6F8FB] dark:bg-[#0B1120] text-slate-900 dark:text-white flex flex-col">
      {/* Kiosk Top Bar (Zero Admin Chrome) */}
      <header className="h-20 px-6 sm:px-10 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <BrandLogo size="lg" subtitle={currentSite.name} />
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <span className="hidden sm:inline font-mono text-lg font-bold text-slate-700 dark:text-slate-200 tabular-nums">
            {clock}
          </span>
          <Select
            aria-label="Site de la borne"
            value={currentSite.id}
            onChange={(e) => setKioskSiteId(e.target.value)}
            className="hidden md:inline-flex w-32 px-3 py-2 text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
          >
            {domain.sites.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code}
              </option>
            ))}
          </Select>
          <button
            type="button"
            onClick={() => setLanguage(language === 'fr' ? 'en' : 'fr')}
            className="px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-sm font-bold flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe className="w-4 h-4 text-indigo-600" />
            <span>{language.toUpperCase()}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/app/dashboard')}
            className="px-3 py-2 text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            Back-office
          </button>
        </div>
      </header>

      {/* Main Kiosk Viewport */}
      <main className="flex-1 flex flex-col justify-center p-5 sm:p-8 lg:p-12 max-w-5xl w-full mx-auto">
        {!isHome && (
          <div className="mb-6 flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t('common.back', language)}</span>
            </button>
            <button
              type="button"
              onClick={resetAndHome}
              className="text-sm font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              {language === 'fr' ? 'Recommencer' : 'Start over'}
            </button>
          </div>
        )}

        <Routes>
          {/* Welcome Screen */}
          <Route
            path="/"
            element={
              <div className="space-y-8">
                <div className="relative rounded-3xl overflow-hidden bg-indigo-950 text-white p-8 sm:p-10">
                  <img
                    src={kioskReceptionHeroImg}
                    alt="Réception AYO"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover opacity-35"
                  />
                  <div className="relative z-10 max-w-2xl space-y-2">
                    <p className="text-xs font-mono uppercase tracking-wider text-indigo-200">
                      {currentSite.mainReceptionName} · {DEMO_TODAY}
                    </p>
                    <h1 className="text-3xl sm:text-5xl font-display font-bold leading-tight">
                      {t('kiosk.welcome', language)}
                    </h1>
                    <p className="text-base sm:text-lg text-indigo-100">
                      {language === 'fr'
                        ? 'Enregistrez votre arrivée en quelques instants sur cette borne tactile.'
                        : 'Check in quickly using this self-service visitor kiosk.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                  <button
                    type="button"
                    onClick={() => navigate('/kiosk/invitation')}
                    className="p-7 rounded-3xl bg-indigo-700 hover:bg-indigo-800 text-white text-left flex flex-col justify-between min-h-[180px] transition-colors cursor-pointer"
                  >
                    <QrCode className="w-10 h-10" />
                    <div>
                      <h2 className="text-xl font-bold">{t('kiosk.hasInvite', language)}</h2>
                      <p className="text-sm text-indigo-100 mt-1">
                        {language === 'fr'
                          ? 'Scanner un QR Code ou saisir mon code'
                          : 'Scan QR Code or enter code'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/kiosk/registration')}
                    className="p-7 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 hover:border-indigo-500 text-left flex flex-col justify-between min-h-[180px] transition-colors cursor-pointer"
                  >
                    <UserPlus className="w-10 h-10 text-indigo-600" />
                    <div>
                      <h2 className="text-xl font-bold">{t('kiosk.newVisitor', language)}</h2>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {language === 'fr'
                          ? 'Créer une demande de visite sur place'
                          : 'Register as a walk-in visitor'}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => navigate('/kiosk/host')}
                    className="p-7 rounded-3xl bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 hover:border-indigo-500 text-left flex flex-col justify-between min-h-[180px] transition-colors cursor-pointer"
                  >
                    <UserCheck className="w-10 h-10 text-indigo-600" />
                    <div>
                      <h2 className="text-xl font-bold">{t('kiosk.meetingEmployee', language)}</h2>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {language === 'fr'
                          ? 'Sélectionner directement mon hôte'
                          : 'Select your host directly'}
                      </p>
                    </div>
                  </button>
                </div>

                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={handleRequestAssistance}
                    className="inline-flex items-center gap-3 px-6 py-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-sm font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    <HelpCircle className="w-5 h-5 text-amber-600" />
                    <span>{t('kiosk.assistance', language)}</span>
                  </button>
                </div>
              </div>
            }
          />

          {/* Language Screen */}
          <Route
            path="/language"
            element={
              <div className="max-w-lg mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6 text-center">
                <h2 className="text-2xl font-bold">Choisir la langue / Choose Language</h2>
                <div className="grid grid-cols-2 gap-4">
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage('fr');
                      navigate('/kiosk');
                    }}
                    className="p-6 rounded-2xl border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-600 text-lg font-bold cursor-pointer"
                  >
                    Français
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLanguage('en');
                      navigate('/kiosk');
                    }}
                    className="p-6 rounded-2xl border-2 border-slate-200 dark:border-slate-700 hover:border-indigo-600 text-lg font-bold cursor-pointer"
                  >
                    English
                  </button>
                </div>
              </div>
            }
          />

          {/* Invitation Flow */}
          <Route
            path="/invitation"
            element={
              <div className="max-w-xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6">
                <div>
                  <h2 className="text-2xl font-bold">
                    {language === 'fr' ? 'Votre code d’invitation' : 'Your Invitation Code'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {language === 'fr'
                      ? 'Saisissez le code reçu ou simulez le scan de votre QR Code.'
                      : 'Enter your code or simulate scanning your QR Code.'}
                  </p>
                </div>

                <input
                  value={draft.invitationCode}
                  onChange={(e) => setDraft({ ...draft, invitationCode: e.target.value })}
                  placeholder="INV-2026-105"
                  aria-label="Code d'invitation"
                  className="w-full px-5 py-4 text-xl font-mono rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 focus:outline-none focus:border-indigo-600"
                />

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-slate-400">Codes démo rapides :</span>
                  {domain.invitations
                    .filter((i) => i.status === 'Prepared')
                    .slice(0, 2)
                    .map((i) => (
                      <button
                        key={i.id}
                        type="button"
                        onClick={() => setDraft({ ...draft, invitationCode: i.code })}
                        className="px-3 py-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300 font-mono font-semibold cursor-pointer"
                      >
                        {i.code}
                      </button>
                    ))}
                </div>

                {error && <p className="text-sm font-semibold text-red-600">{error}</p>}

                <Button
                  variant="primary"
                  size="lg"
                  className="w-full min-h-[56px] text-base"
                  onClick={handleVerifyInvitation}
                  icon={<ArrowRight className="w-5 h-5" />}
                >
                  {language === 'fr' ? 'Vérifier mon invitation' : 'Verify Invitation'}
                </Button>
              </div>
            }
          />

          {/* New Visitor Registration (Step 1: Personal & Phone only mandatory) */}
          <Route
            path="/registration"
            element={
              <div className="max-w-2xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6">
                <div>
                  <h2 className="text-2xl font-bold">
                    {language === 'fr' ? '1. Vos coordonnées' : '1. Your Information'}
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    {language === 'fr'
                      ? 'Seuls le prénom, le nom et le téléphone sont obligatoires.'
                      : 'Only first name, last name, and phone number are required.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    value={draft.firstName}
                    onChange={(e) => setDraft({ ...draft, firstName: e.target.value })}
                    placeholder={language === 'fr' ? 'Prénom *' : 'First name *'}
                    aria-label={language === 'fr' ? 'Prénom *' : 'First name *'}
                    className="px-4 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <input
                    value={draft.lastName}
                    onChange={(e) => setDraft({ ...draft, lastName: e.target.value })}
                    placeholder={language === 'fr' ? 'Nom *' : 'Last name *'}
                    aria-label={language === 'fr' ? 'Nom *' : 'Last name *'}
                    className="px-4 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <div className="sm:col-span-2 flex gap-2">
                    <Select
                      aria-label={language === 'fr' ? 'Indicatif pays' : 'Country code'}
                      value={draft.phoneCountryCode}
                      onChange={(e) => setDraft({ ...draft, phoneCountryCode: e.target.value })}
                      className="w-28 px-3 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    >
                      {PHONE_COUNTRY_CODES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code}
                        </option>
                      ))}
                    </Select>
                    <input
                      value={draft.phone}
                      onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
                      placeholder={language === 'fr' ? 'Numéro de téléphone *' : 'Phone number *'}
                      aria-label={language === 'fr' ? 'Numéro de téléphone *' : 'Phone number *'}
                      className="flex-1 px-4 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                    />
                  </div>
                  <input
                    value={draft.organization}
                    onChange={(e) => setDraft({ ...draft, organization: e.target.value })}
                    placeholder={
                      language === 'fr' ? 'Entreprise / Société (optionnel)' : 'Company (optional)'
                    }
                    aria-label={language === 'fr' ? 'Entreprise (optionnel)' : 'Company (optional)'}
                    className="px-4 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                  <input
                    type="email"
                    value={draft.email}
                    onChange={(e) => setDraft({ ...draft, email: e.target.value })}
                    placeholder={language === 'fr' ? 'E-mail (optionnel)' : 'Email (optional)'}
                    aria-label={language === 'fr' ? 'E-mail (optionnel)' : 'Email (optional)'}
                    className="px-4 py-4 text-base rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
                  />
                </div>
                {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
                <Button
                  variant="primary"
                  size="lg"
                  className="w-full min-h-[56px] text-base"
                  onClick={() => {
                    if (!draft.firstName.trim() || !draft.lastName.trim() || !draft.phone.trim()) {
                      setError(
                        language === 'fr'
                          ? 'Veuillez renseigner votre prénom, votre nom et votre numéro de téléphone.'
                          : 'Please fill in your first name, last name, and phone number.'
                      );
                      return;
                    }
                    setError(null);
                    navigate('/kiosk/host');
                  }}
                >
                  {language === 'fr' ? 'Continuer' : 'Continue'}
                </Button>
              </div>
            }
          />

          {/* Host Selection */}
          <Route
            path="/host"
            element={
              <div className="max-w-3xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6">
                <h2 className="text-2xl font-bold">
                  {language === 'fr'
                    ? 'Qui venez-vous rencontrer ?'
                    : 'Who are you visiting today?'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[360px] overflow-y-auto">
                  {siteHosts.map((h) => {
                    const selected = draft.hostEmployeeId === h.id;
                    return (
                      <button
                        key={h.id}
                        type="button"
                        onClick={() => {
                          setDraft({ ...draft, hostEmployeeId: h.id });
                          if (!draft.firstName.trim()) {
                            navigate('/kiosk/registration');
                          } else {
                            navigate('/kiosk/purpose');
                          }
                        }}
                        className={`p-5 rounded-2xl border-2 text-left transition-colors cursor-pointer ${
                          selected
                            ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/40'
                            : 'border-slate-200 dark:border-slate-800 hover:border-indigo-400'
                        }`}
                      >
                        <p className="text-base font-bold">
                          {h.firstName} {h.lastName}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">{h.roleTitle}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
            }
          />

          {/* Purpose Selection */}
          <Route
            path="/purpose"
            element={
              <div className="max-w-2xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6">
                <h2 className="text-2xl font-bold">
                  {language === 'fr' ? 'Motif de votre visite' : 'Purpose of Visit'}
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {domain.visitPurposes
                    .filter((p) => p.active)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setDraft({ ...draft, purposeId: p.id });
                          navigate('/kiosk/compliance?mode=new');
                        }}
                        className="p-5 rounded-2xl border-2 border-slate-200 dark:border-slate-800 hover:border-indigo-600 text-left font-bold text-base cursor-pointer"
                      >
                        {language === 'fr' ? p.labelFr : p.labelEn}
                      </button>
                    ))}
                </div>
              </div>
            }
          />

          {/* Compliance & Safety */}
          <Route
            path="/compliance"
            element={
              <div className="max-w-2xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 space-y-6">
                <div className="flex items-center gap-3">
                  <ShieldCheck className="w-8 h-8 text-indigo-600" />
                  <h2 className="text-2xl font-bold">
                    {language === 'fr'
                      ? 'Consignes de sécurité & Confidentialité'
                      : 'Safety & Privacy Compliance'}
                  </h2>
                </div>

                <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300 space-y-2">
                  <p>
                    1. Le port du badge visiteur de manière visible est obligatoire durant toute
                    votre présence.
                  </p>
                  <p>
                    2. En cas d’alarme, suivez les instructions de votre hôte vers le point de
                    rassemblement.
                  </p>
                  <p className="text-xs text-slate-400 pt-1">
                    {domain.privacySettings.policySummary}
                  </p>
                </div>

                <label className="flex items-center gap-3 p-4 rounded-2xl border-2 border-slate-200 dark:border-slate-700 cursor-pointer text-base font-semibold">
                  <input
                    type="checkbox"
                    className="w-5 h-5"
                    checked={draft.complianceAccepted}
                    onChange={(e) => setDraft({ ...draft, complianceAccepted: e.target.checked })}
                  />
                  <span>
                    {language === 'fr'
                      ? 'J’accepte les consignes de sécurité et les conditions d’accueil'
                      : 'I accept the safety guidelines and visitor terms'}
                  </span>
                </label>

                <Button
                  variant="primary"
                  size="lg"
                  disabled={!draft.complianceAccepted}
                  className="w-full min-h-[56px] text-base"
                  onClick={() => {
                    const params = new URLSearchParams(location.search);
                    if (params.get('mode') === 'invitation') {
                      handleCompleteInvitationCheckIn();
                    } else {
                      handleCompleteNewRegistration();
                    }
                  }}
                >
                  {language === 'fr' ? 'Finaliser mon arrivée' : 'Complete Check-in'}
                </Button>
              </div>
            }
          />

          {/* Confirmation Screen */}
          <Route
            path="/confirmation"
            element={
              <div className="max-w-xl mx-auto w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-8 text-center space-y-6">
                <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mx-auto">
                  {draft.resultStatus === 'assistance' ? (
                    <BellRing className="w-8 h-8 text-amber-600" />
                  ) : (
                    <CheckCircle2 className="w-8 h-8" />
                  )}
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl font-bold">
                    {draft.resultStatus === 'checked-in'
                      ? language === 'fr'
                        ? 'Bienvenue, vous êtes enregistré !'
                        : 'Welcome, you are checked in!'
                      : draft.resultStatus === 'assistance'
                      ? language === 'fr'
                        ? 'Assistance demandée'
                        : 'Assistance Requested'
                      : language === 'fr'
                      ? 'Demande transmise à l’accueil'
                      : 'Request Forwarded to Front Desk'}
                  </h2>
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    {draft.resultMessage}
                  </p>
                </div>

                {draft.resultCode && (
                  <div className="inline-flex flex-col items-center p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                    <QRCodeSVG value={`AYO-KIOSK-${draft.resultCode}`} size={112} />
                    <span className="font-mono font-bold text-sm mt-2">{draft.resultCode}</span>
                  </div>
                )}

                <Button
                  variant="primary"
                  size="lg"
                  className="w-full min-h-[56px]"
                  onClick={resetAndHome}
                >
                  {language === 'fr' ? 'Terminer (retour accueil)' : 'Done (return home)'}
                </Button>
              </div>
            }
          />
        </Routes>
      </main>
    </div>
  );
}
