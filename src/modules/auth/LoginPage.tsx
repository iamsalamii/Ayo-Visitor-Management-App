import React, { useState } from 'react';
import { ArrowRight, Eye, EyeOff, Fingerprint, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAppStore } from '../../core/state/useAppStore';
import { ayoApi, setAccessToken } from '../../services/api/apiClient';
import { base64UrlToBuffer, bufferToBase64Url } from '../../lib/webauthn';
import { t } from '../../core/localization/i18n';
import { BrandLogo } from '../../shared/components/BrandLogo';
import { Button, inputClassName, labelClassName } from '../../shared/components/UI';

export function LoginPage() {
  const navigate = useNavigate();
  const domain = useAppStore((s) => s.domain);
  const loginWithBackend = useAppStore((s) => s.loginWithBackend);
  const loginAsUser = useAppStore((s) => s.loginAsUser);
  const language = useAppStore((s) => s.language);
  const setLanguage = useAppStore((s) => s.setLanguage);

  const [email, setEmail] = useState('camille.laurent@vespera-demo.example');
  const [password, setPassword] = useState('demo-enterprise-2026');
  const [showPwd, setShowPwd] = useState(false);
  const [mfaStep, setMfaStep] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password.trim()) {
      setError('Veuillez saisir un e-mail et un mot de passe.');
      return;
    }
    if (mfaStep) {
      if (!useRecovery && !totpCode.trim()) {
        setError('Veuillez saisir le code TOTP à 6 chiffres.');
        return;
      }
      if (useRecovery && !recoveryCode.trim()) {
        setError('Veuillez saisir un code de récupération.');
        return;
      }
    }
    const res = await loginWithBackend(
      email,
      password,
      mfaStep && !useRecovery ? totpCode.trim() : undefined,
      mfaStep && useRecovery ? recoveryCode.trim() : undefined
    );
    if (!res.ok) {
      if (res.error?.includes('MFA_REQUIRED')) {
        setMfaStep(true);
        setError(null);
        return;
      }
      setError(res.error || 'Connexion refusée.');
      return;
    }
    navigate('/app/dashboard');
  };

  const handlePasskeyLogin = async () => {
    setError(null);
    if (!email.trim()) {
      setError('Saisissez votre e-mail pour vous connecter par Passkey.');
      return;
    }
    if (!window.PublicKeyCredential) {
      setError('WebAuthn / Passkeys non supporté par ce navigateur.');
      return;
    }
    try {
      const { challengeId, options } = await ayoApi.beginPasskeyLogin(email);
      const publicKey: PublicKeyCredentialRequestOptions = {
        ...options,
        challenge: base64UrlToBuffer(options.challenge),
        allowCredentials: (options.allowCredentials || []).map((c: any) => ({
          ...c,
          id: base64UrlToBuffer(c.id),
        })),
      };
      const cred = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
      if (!cred) throw new Error('Authentification Passkey annulée.');
      const response = cred.response as AuthenticatorAssertionResponse;
      const session = await ayoApi.completePasskeyLogin({
        challengeId,
        assertionResponse: {
          id: cred.id,
          rawId: bufferToBase64Url(cred.rawId),
          type: cred.type,
          clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
          response: {
            authenticatorData: bufferToBase64Url(response.authenticatorData),
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            signature: bufferToBase64Url(response.signature),
            userHandle: response.userHandle ? bufferToBase64Url(response.userHandle) : null,
          },
        },
      });
      await useAppStore.getState().applyBackendSession(session);
      navigate('/app/dashboard');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Échec de connexion par Passkey.');
    }
  };

  const quickUsers = domain.users.slice(0, 6);

  return (
    <div className="min-h-screen bg-[#F6F8FB] dark:bg-[#0B1120] flex flex-col justify-center items-center p-4 sm:p-6 lg:p-10">
      <div className="w-full max-w-5xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-3xl shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Left Visual Panel (Inspired by Reference #1) */}
        <div className="lg:col-span-6 p-3 sm:p-4 flex">
          <div className="relative w-full rounded-2xl overflow-hidden min-h-[320px] lg:min-h-[560px] flex flex-col justify-between p-7 sm:p-9 text-white bg-indigo-950">
            <img
              src="/src/assets/images/login_enterprise_lobby_1794768530002.jpg"
              alt="Atrium d'accueil AYO"
              referrerPolicy="no-referrer"
              className="absolute inset-0 w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-indigo-950/95 via-indigo-950/60 to-indigo-900/40" />

            <div className="relative z-10 flex items-center justify-between">
              <BrandLogo size="md" inverted subtitle="Accueil & Visiteurs" />
              <button
                type="button"
                onClick={() => setLanguage(language === 'fr' ? 'en' : 'fr')}
                className="px-3 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold backdrop-blur-sm transition-colors cursor-pointer"
              >
                {language.toUpperCase()}
              </button>
            </div>

            <div className="relative z-10 space-y-4 mt-12">
              <h1 className="text-3xl sm:text-4xl font-display font-bold leading-tight text-balance">
                {language === 'fr'
                  ? 'Accueillez vos visiteurs, simple comme bonjour.'
                  : 'Welcome your visitors, effortlessly.'}
              </h1>
              <p className="text-sm sm:text-base text-indigo-100/90 max-w-md leading-relaxed">
                {language === 'fr'
                  ? 'Enregistrez une arrivée, imprimez une fiche visiteur ou exportez vos rapports en quelques clics, sans formation technique.'
                  : 'Register arrivals, print visitor sheets, or export reports in just a few clicks.'}
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-2 text-xs text-indigo-200">
                <span>Paris HQ</span>
                <span aria-hidden="true">·</span>
                <span>Lyon Industriel</span>
                <span aria-hidden="true">·</span>
                <span>London</span>
                <span aria-hidden="true">·</span>
                <span>Rotterdam</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="lg:col-span-6 p-7 sm:p-10 flex flex-col justify-center space-y-6">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-700 dark:text-indigo-400 mb-2">
              <ShieldCheck className="w-4 h-4" />
              <span>Simulation Enterprise Frontend</span>
            </div>
            <h2 className="text-2xl font-display font-bold text-slate-900 dark:text-white">
              {t('login.title', language)}
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              {t('login.subtitle', language)}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-email" className={labelClassName}>
                {t('login.email', language)}
              </label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={inputClassName}
                placeholder="nom@vespera-demo.example"
              />
            </div>

            <div>
              <label htmlFor="login-password" className={labelClassName}>
                {t('login.password', language)}
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPwd ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className={`${inputClassName} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  aria-label={showPwd ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mfaStep && (
              <div className="p-3.5 rounded-xl border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-indigo-900 dark:text-indigo-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4" />
                    {useRecovery ? 'Code de récupération MFA' : 'Vérification MFA (TOTP)'}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setUseRecovery((v) => !v);
                      setError(null);
                    }}
                    className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                  >
                    {useRecovery ? 'Utiliser un code TOTP' : 'Utiliser un code de récupération'}
                  </button>
                </div>
                {!useRecovery ? (
                  <input
                    id="login-totp"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="Code à 6 chiffres (ex. 123456)"
                    className={inputClassName}
                  />
                ) : (
                  <input
                    id="login-recovery"
                    type="text"
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value)}
                    placeholder="Code de récupération à usage unique"
                    className={inputClassName}
                  />
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              {mfaStep && (
                <Button
                  type="button"
                  variant="ghost"
                  size="lg"
                  onClick={() => {
                    setMfaStep(false);
                    setTotpCode('');
                    setRecoveryCode('');
                    setError(null);
                  }}
                >
                  Retour
                </Button>
              )}
              <Button
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                icon={<ArrowRight className="w-4 h-4" />}
              >
                {mfaStep ? 'Vérifier et se connecter' : t('login.submit', language)}
              </Button>
            </div>
            {!mfaStep && (
              <Button
                type="button"
                variant="secondary"
                size="md"
                className="w-full"
                icon={<Fingerprint className="w-4 h-4" />}
                onClick={() => void handlePasskeyLogin()}
              >
                Se connecter avec une Passkey (FIDO2)
              </Button>
            )}
          </form>

          {/* Quick Role Demo Access — strictly Dev + explicit opt-in only */}
          {import.meta.env.DEV && import.meta.env.VITE_ENABLE_DEMO_QUICK_LOGIN === 'true' && (
          <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800 space-y-2.5">
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              {t('login.quickRole', language)}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {quickUsers.map((u) => {
                const role = domain.roles.find((r) => r.id === u.roleId);
                return (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      loginAsUser(u.id);
                      navigate('/app/dashboard');
                    }}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-indigo-400 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 text-left transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {u.firstName} {u.lastName}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {language === 'fr' ? role?.name : role?.nameEn}
                      </p>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Kiosk Entry */}
          <div className="pt-2 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-400">
              Authentification sécurisée JWT
            </span>
            <Button
              variant="outline"
              size="sm"
              icon={<MonitorSmartphone className="w-4 h-4 text-indigo-600" />}
              onClick={() => navigate('/kiosk')}
            >
              {t('login.openKiosk', language)}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
