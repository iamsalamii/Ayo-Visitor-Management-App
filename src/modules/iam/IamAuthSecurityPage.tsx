import { useCallback, useEffect, useState } from 'react';
import { Fingerprint, KeyRound, Laptop, Plus, RefreshCw, ShieldAlert, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { ayoApi, getAccessToken } from '../../services/api/apiClient';
import { base64UrlToBuffer, bufferToBase64Url } from '../../lib/webauthn';
import { useAppStore } from '../../core/state/useAppStore';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  PageHeader,
  StatusLabel,
  inputClassName,
  labelClassName,
} from '../../shared/components/UI';

type AuthTab = 'mfa' | 'sessions' | 'oidc' | 'policy';

export function IamAuthSecurityPage() {
  const pushToast = useAppStore((s) => s.pushToast);

  const [tab, setTab] = useState<AuthTab>('mfa');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [mfaList, setMfaList] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);
  const [oidcClients, setOidcClients] = useState<any[]>([]);

  const [totpEnroll, setTotpEnroll] = useState<{ enrollmentId: string; secretBase32: string; otpAuthUri: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);

  const [oidcModalOpen, setOidcModalOpen] = useState(false);
  const [oidcForm, setOidcForm] = useState({
    clientId: '',
    displayName: '',
    clientSecret: '',
    clientType: 'confidential',
    redirectUris: '',
    requirePkce: true,
  });
  const [orgPolicy, setOrgPolicy] = useState<any>({
    requireMfaForAdmins: false,
    requireMfaForAllUsers: false,
    allowTotp: true,
    allowPasskeys: true,
    sessionTimeoutMinutes: 15,
    refreshTokenDays: 7,
    allowedDomainsCsv: '',
    auditRetentionDays: 365,
  });

  const isConnected = Boolean(getAccessToken());

  const loadData = useCallback(async () => {
    if (!getAccessToken()) return;
    setLoading(true);
    setError(null);
    try {
      const [m, s, c, p] = await Promise.all([
        ayoApi.listMyMfa(),
        ayoApi.listIamSessions(),
        ayoApi.listOidcClients().catch(() => []),
        ayoApi.getOrgSecurityPolicy().catch(() => null),
      ]);
      setMfaList(m);
      setSessions(s);
      setOidcClients(c);
      if (p) setOrgPolicy(p);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur chargement sécurité authentification.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleStartTotp = async () => {
    setError(null);
    setRecoveryCodes(null);
    try {
      const res = await ayoApi.enrollTotp('Authenticator App');
      setTotpEnroll(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur enrôlement TOTP.');
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!totpEnroll) return;
    setError(null);
    try {
      const res = await ayoApi.verifyTotp(totpEnroll.enrollmentId, totpCode);
      setRecoveryCodes(res.recoveryCodes || []);
      setTotpEnroll(null);
      setTotpCode('');
      pushToast({ type: 'success', title: 'MFA TOTP activé' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Code TOTP invalide.');
    }
  };

  const handleCreateOidc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const redirectUris = oidcForm.redirectUris
        .split(',')
        .map((u) => u.trim())
        .filter(Boolean);
      await ayoApi.createOidcClient({
        clientId: oidcForm.clientId,
        displayName: oidcForm.displayName,
        clientSecret: oidcForm.clientSecret || undefined,
        clientType: oidcForm.clientType,
        redirectUris,
        requirePkce: oidcForm.requirePkce,
      });
      pushToast({ type: 'success', title: 'Client OIDC / OAuth2 créé' });
      setOidcModalOpen(false);
      setOidcForm({ clientId: '', displayName: '', clientSecret: '', clientType: 'confidential', redirectUris: '', requirePkce: true });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur création client OIDC.');
    }
  };

  const handleRegisterPasskey = async () => {
    setError(null);
    if (!window.PublicKeyCredential) {
      setError('WebAuthn / Passkeys non supporté par ce navigateur.');
      return;
    }
    try {
      const { challengeId, options } = await ayoApi.beginPasskeyRegister();
      const publicKey: PublicKeyCredentialCreationOptions = {
        ...options,
        challenge: base64UrlToBuffer(options.challenge),
        user: { ...options.user, id: base64UrlToBuffer(options.user.id) },
        excludeCredentials: (options.excludeCredentials || []).map((c: any) => ({
          ...c,
          id: base64UrlToBuffer(c.id),
        })),
      };
      const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
      if (!cred) throw new Error('Création de la Passkey annulée.');
      const response = cred.response as AuthenticatorAttestationResponse;
      await ayoApi.completePasskeyRegister({
        challengeId,
        label: 'Passkey FIDO2',
        attestationResponse: {
          id: cred.id,
          rawId: bufferToBase64Url(cred.rawId),
          type: cred.type,
          clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {},
          response: {
            attestationObject: bufferToBase64Url(response.attestationObject),
            clientDataJSON: bufferToBase64Url(response.clientDataJSON),
            transports: response.getTransports ? response.getTransports() : [],
          },
        },
      });
      pushToast({ type: 'success', title: 'Passkey FIDO2 enregistrée' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur enregistrement Passkey.');
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await ayoApi.updateOrgSecurityPolicy(orgPolicy);
      pushToast({ type: 'success', title: 'Politique de sécurité enregistrée' });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur sauvegarde politique sécurité.');
    }
  };

  if (!isConnected) {
    return (
      <div className="space-y-6">
        <PageHeader title="Authentification Enterprise (MFA, Sessions & OIDC)" />
        <EmptyState
          icon={<ShieldAlert className="w-8 h-8 text-amber-500" />}
          title="Connexion backend requise"
          description="Connectez-vous pour configurer la MFA TOTP, révoquer des sessions ou gérer les clients OIDC."
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Authentification Enterprise (MFA, Sessions & OIDC)"
        subtitle="Protection TOTP (RFC 6238), gestion des sessions actives et serveur OAuth 2.0 / OIDC (OpenIddict)."
        actions={
          <div className="flex items-center gap-2">
            <Button variant="secondary" icon={<RefreshCw className="w-4 h-4" />} onClick={() => void loadData()}>
              Actualiser
            </Button>
            {tab === 'mfa' && (
              <>
                <Button variant="secondary" icon={<Fingerprint className="w-4 h-4" />} onClick={() => void handleRegisterPasskey()}>
                  Ajouter Passkey FIDO2
                </Button>
                <Button variant="primary" icon={<Smartphone className="w-4 h-4" />} onClick={() => void handleStartTotp()}>
                  Configurer TOTP
                </Button>
              </>
            )}
            {tab === 'oidc' && (
              <Button variant="primary" icon={<Plus className="w-4 h-4" />} onClick={() => setOidcModalOpen(true)}>
                Nouveau client OIDC
              </Button>
            )}
          </div>
        }
      />

      {error && <ErrorBanner message={error} />}

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          { id: 'mfa' as const, label: `Facteurs MFA (${mfaList.length})`, icon: Smartphone },
          { id: 'sessions' as const, label: `Sessions actives (${sessions.filter((s) => !s.revokedAt).length})`, icon: Laptop },
          { id: 'oidc' as const, label: `Clients OIDC / OAuth2 (${oidcClients.length})`, icon: KeyRound },
          { id: 'policy' as const, label: 'Politique Sécurité Org', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'bg-indigo-700 text-white'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {loading && (
        <Card>
          <p className="text-xs text-slate-500">Chargement...</p>
        </Card>
      )}

      {!loading && tab === 'mfa' && (
        <div className="space-y-4">
          {totpEnroll && (
            <Card className="space-y-4">
              <h3 className="text-sm font-bold">Activer l’authentification à deux facteurs (TOTP)</h3>
              <div className="flex flex-col sm:flex-row gap-6 items-start">
                <div className="p-3 bg-white rounded-xl border border-slate-200">
                  <QRCodeSVG value={totpEnroll.otpAuthUri} size={140} />
                </div>
                <form onSubmit={handleVerifyTotp} className="space-y-3 flex-1">
                  <p className="text-xs text-slate-500">
                    Scannez ce QR code dans Google Authenticator / Microsoft Authenticator ou saisissez la clé :{' '}
                    <code className="font-mono font-bold text-slate-800 dark:text-slate-200">{totpEnroll.secretBase32}</code>
                  </p>
                  <div className="flex gap-2 items-end">
                    <div className="flex-1 max-w-xs">
                      <label className={labelClassName}>Code à 6 chiffres</label>
                      <input
                        required
                        value={totpCode}
                        onChange={(e) => setTotpCode(e.target.value)}
                        placeholder="123456"
                        className={inputClassName}
                      />
                    </div>
                    <Button type="submit" variant="primary">
                      Valider et activer
                    </Button>
                  </div>
                </form>
              </div>
            </Card>
          )}

          {recoveryCodes && (
            <Card className="space-y-2 border-amber-300 dark:border-amber-800">
              <h3 className="text-sm font-bold text-amber-700 dark:text-amber-300">
                Codes de récupération à usage unique (à conserver)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 font-mono text-xs">
                {recoveryCodes.map((c) => (
                  <div key={c} className="p-2 rounded bg-slate-100 dark:bg-slate-800 text-center font-bold">
                    {c}
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card className="divide-y divide-slate-100 dark:divide-slate-800">
            {mfaList.map((m) => (
              <div key={m.id} className="py-3 flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">
                    {m.label} <span className="ml-1.5 font-mono text-[11px] text-slate-400">({m.factorType})</span>
                  </p>
                  <p className="text-xs text-slate-500">
                    Vérifié : {m.verified ? 'Oui' : 'En attente'} · Activé : {m.enabled ? 'Oui' : 'Non'}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusLabel label={m.enabled ? 'Actif' : 'Inactif'} tone={m.enabled ? 'success' : 'neutral'} />
                  <Button
                    variant="ghost"
                    size="sm"
                    icon={<Trash2 className="w-3.5 h-3.5" />}
                    onClick={async () => {
                      await ayoApi.disableMfa(m.id);
                      pushToast({ type: 'info', title: 'Facteur MFA supprimé' });
                      await loadData();
                    }}
                  >
                    Supprimer
                  </Button>
                </div>
              </div>
            ))}
            {mfaList.length === 0 && (
              <p className="py-6 text-center text-xs text-slate-500">Aucun facteur MFA configuré sur ce compte.</p>
            )}
          </Card>
        </div>
      )}

      {!loading && tab === 'sessions' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {sessions.map((s) => (
            <div key={s.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">
                  {s.deviceLabel} <span className="font-mono text-[11px] text-slate-400">({s.id})</span>
                </p>
                <p className="text-xs text-slate-500">
                  Utilisateur: {s.userId} · IP: {s.ipAddress || 'N/A'} · Créée le {new Date(s.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusLabel label={s.revokedAt ? 'Révoquée' : 'Active'} tone={s.revokedAt ? 'danger' : 'success'} />
                {!s.revokedAt && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={async () => {
                      await ayoApi.revokeIamSession(s.id);
                      pushToast({ type: 'info', title: 'Session révoquée' });
                      await loadData();
                    }}
                  >
                    Révoquer
                  </Button>
                )}
              </div>
            </div>
          ))}
          {sessions.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">Aucune session enregistrée.</p>
          )}
        </Card>
      )}

      {!loading && tab === 'oidc' && (
        <Card className="divide-y divide-slate-100 dark:divide-slate-800">
          {oidcClients.map((c) => (
            <div key={c.clientId} className="py-3 flex items-center justify-between gap-3">
              <div>
                <p className="font-bold text-sm">{c.displayName}</p>
                <p className="text-xs font-mono text-slate-500">{c.clientId}</p>
              </div>
              <StatusLabel label="OAuth 2.0 / OIDC" tone="info" />
            </div>
          ))}
          {oidcClients.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-500">
              Aucun client OIDC configuré. Endpoint token : <code>/connect/token</code>.
            </p>
          )}
        </Card>
      )}

      {!loading && tab === 'policy' && (
        <Card>
          <form onSubmit={handleSavePolicy} className="space-y-4">
            <h3 className="text-sm font-bold">Politique MFA, Sessions & Audit de l’organisation</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(orgPolicy.requireMfaForAdmins)}
                  onChange={(e) => setOrgPolicy((p: any) => ({ ...p, requireMfaForAdmins: e.target.checked }))}
                />
                Exiger MFA pour les administrateurs
              </label>
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={Boolean(orgPolicy.requireMfaForAllUsers)}
                  onChange={(e) => setOrgPolicy((p: any) => ({ ...p, requireMfaForAllUsers: e.target.checked }))}
                />
                Exiger MFA pour tous les utilisateurs
              </label>
              <div>
                <label className={labelClassName}>Expiration JWT (minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={480}
                  value={orgPolicy.sessionTimeoutMinutes ?? 15}
                  onChange={(e) => setOrgPolicy((p: any) => ({ ...p, sessionTimeoutMinutes: Number(e.target.value) }))}
                  className={inputClassName}
                />
              </div>
              <div>
                <label className={labelClassName}>Rétention audit (jours)</label>
                <input
                  type="number"
                  min={30}
                  max={3650}
                  value={orgPolicy.auditRetentionDays ?? 365}
                  onChange={(e) => setOrgPolicy((p: any) => ({ ...p, auditRetentionDays: Number(e.target.value) }))}
                  className={inputClassName}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="primary">
                Enregistrer la politique
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Modal open={oidcModalOpen} onClose={() => setOidcModalOpen(false)} title="Nouveau client OAuth 2.0 / OIDC">
        <form onSubmit={handleCreateOidc} className="space-y-4">
          <div>
            <label className={labelClassName}>Client ID *</label>
            <input
              required
              value={oidcForm.clientId}
              onChange={(e) => setOidcForm((f) => ({ ...f, clientId: e.target.value }))}
              placeholder="ex. hr-sync-service"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Nom affiché *</label>
            <input
              required
              value={oidcForm.displayName}
              onChange={(e) => setOidcForm((f) => ({ ...f, displayName: e.target.value }))}
              placeholder="ex. Connecteur SIRH"
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Client Secret (généré automatiquement si vide)</label>
            <input
              type="password"
              value={oidcForm.clientSecret}
              onChange={(e) => setOidcForm((f) => ({ ...f, clientSecret: e.target.value }))}
              className={inputClassName}
            />
          </div>
          <div>
            <label className={labelClassName}>Redirect URIs OIDC (séparés par virgule)</label>
            <input
              value={oidcForm.redirectUris}
              onChange={(e) => setOidcForm((f) => ({ ...f, redirectUris: e.target.value }))}
              placeholder="https://app.exemple.fr/callback"
              className={inputClassName}
            />
          </div>
          <label className="flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={oidcForm.requirePkce}
              onChange={(e) => setOidcForm((f) => ({ ...f, requirePkce: e.target.checked }))}
            />
            Exiger PKCE (Authorization Code + S256)
          </label>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <Button type="button" variant="ghost" onClick={() => setOidcModalOpen(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Créer le client
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
