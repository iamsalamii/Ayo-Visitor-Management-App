# AYO UNIFIED IAM — GUIDES ENTERPRISE, RUNBOOKS & REGISTRE DES RISQUES

## 1. Guide de Configuration Enterprise (Production)
Variables / secrets obligatoires hors `Development` et `Testing` :
- `ConnectionStrings__DefaultConnection` : PostgreSQL 18+ avec TLS (`SSL Mode=Require`).
- `Jwt__SigningKey` : clé symétrique aléatoire >= 32 caractères.
- `Qr__HmacKey` : clé HMAC dédiée >= 32 caractères.
- `DataProtection__KeysPath` : volume persistant chiffré + `DataProtection__CertificatePath` (+ `DataProtection__CertificatePassword`).
- `OpenIddict__SigningCertPath` & `OpenIddict__EncryptionCertPath` (+ mots de passe `.pfx` hors dépôt).
- `Cors__AllowedOrigins__0` : URL HTTPS exacte du frontend.
- `WebAuthn__ServerDomain` & `WebAuthn__Origins__0` : domaine RP ID et origine HTTPS.

## 2. Runbooks d'Exploitation & Dépannage
- **Rotation des certificats OpenIddict :** ajouter le nouveau `.pfx` en parallèle de l'ancien durant la fenêtre d'expiration des tokens, puis retirer l'ancien.
- **Perte de clé DataProtection :** les secrets TOTP deviennent illisibles (`CryptographicException` strict sans fallback en clair) → réinitialiser les facteurs MFA des comptes affectés via un administrateur.
- **Incident de session / compromission :** révoquer la session (`POST /api/v1/iam/auth/sessions/{id}/revoke`) ou exécuter `OffboardIdentityAsync` (`POST /api/v1/iam/identities/{id}/offboard`) → blocage immédiat de tous les JWT et refresh tokens.
- **Export d'audit :** `GET /api/v1/activity-logs/export` (CSV protégé contre l'injection de formules).

## 3. Registre des Risques Résiduels
1. **Dépendances externes non connectées localement :** `LDAP`, `ActiveDirectory`, `EntraID`, `SAML`, contrôleurs physiques OSDP/Wiegand, passerelles SMTP/SMS.
2. **Validation navigateur E2E :** l'assertion WebAuthn `navigator.credentials.create/get` et le parcours UI complet doivent être rejoués sous Playwright avec Chrome DevTools / authenticator virtuel activé.
3. **Conformité réglementaire :** aucune certification officielle (NIST SP 800-63-4 / 800-207 / ISO 27001) n'est revendiquée sans audit externe dédié.
