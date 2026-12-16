# CHANGELOG.md

## [3.0.0-enterprise-iam] — 2026-12-12
### Added & Fixed (Lots A à M)
- **Lot A (`SEC-15`) :** Résolution de `GHSA-jhxf-6qff-p2jg` (`CVE-2026-128145`) via `Microsoft.Bcl.Cryptography 10.0.16` (`0` vulnérabilité NuGet sur les 7 projets).
- **Lot C (OIDC Auth Code + PKCE & FIDO2 WebAuthn & OrgSecurityPolicy) :** Endpoints `/connect/authorize`, `/connect/userinfo`, `/connect/endsession`, Discovery & JWKS OpenIddict, `WebAuthnService` (`Fido2` `4.3.3`) avec anti-rejeu `SignCount`, `OrgSecurityPolicy` par tenant.
- **Lot D & F (SCIM 2.0 complet & Connecteurs) :** `/scim/v2/Schemas`, `/ResourceTypes`, `/Users` (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`), `/Groups` (`GET`/`POST`/`PUT`/`PATCH`/`DELETE`), `filter`, pagination, `ETag`/`If-Match` (`412`), retry/backoff `ProvisioningJob` et test HTTP `SCIM2`.
- **Lots E, G, H, I, K :** IGA (`ApprovalDelegation`, annulation, escalade, anti-auto-approbation, SoD rôles), JML (`Move`, `Offboard`), AuthZ ABAC/ReBAC, plages horaires Physical Access + révocation, `X-Correlation-Id`, export CSV audit.
- **Lot J (Frontend) :** Passkeys FIDO2 (`LoginPage.tsx`, `IamAuthSecurityPage.tsx`), config PKCE OIDC, Politique Sécurité Org, actions IGA/Connecteurs/Jobs/Physical Access en préservant intégralement le Design System.
- **Tests & Docs (Lots L & M) :** `8/8` Unit, `28/28` Integration PostgreSQL 18, `17/17` Frontend, `0` erreur lint, `vite build` OK ; création de `AYO_UNIFIED_IAM_MASTER_COMPLETION_REPORT.md`.

## [2.2.0-vague2-1-hardening] — 2026-12-10
### Security & Data Integrity
- **SEC-08 (OpenIddict) :** Support de certificats X.509 persistants (`OpenIddict:SigningCertPath` / `EncryptionCertPath`), fail-fast hors `Development`/`Testing`, continuité validée après redémarrage d'hôte.
- **SEC-09 (DataProtection) :** Protection des clés XML au repos (`ProtectKeysWithCertificate` / `ProtectKeysWithDpapi`, fail-fast hors `Development`/`Testing`), préfixe `enc:v1:`, suppression du fallback plaintext sur `CryptographicException`, et migration idempotente `IamBootstrapService.MigrateLegacyTotpSecretsAsync`.
- **SEC-10 (Logout) :** `AuthService.LogoutAsync` révoque transactionnellement l'`AuthSession` et uniquement les `RefreshTokens` liés à cette session (idempotent, autres sessions préservées).
- **SEC-11 (`sid` strict) :** `RequirePermissionAttribute` et `AuthorizationEngineService.EvaluatePermissionAsync` exigent désormais un claim `sid` valide/actif pour tout JWT utilisateur (`401` si absent), sans impacter `SCIM`, `OpenIddict` ni `Public`.
- **SEC-12 (`Refresh` & `Identity.Status`) :** `AuthService.RefreshAsync` et `LoginAsync` vérifient `Identity.Status == "Active"` et révoquent la session si suspendue ; révocation proactive dans `TransitionIdentityStatusAsync`, `ScimPatchUserAsync` et `ScimDeleteUserAsync`.
- **SEC-13 (`MergeIdentitiesAsync`) :** Déduplication des `IdentityEntitlements` et `PhysicalAccessGrants` actifs, transfert de `AccessRequests`, `AccessReviewItems` et `OrganizationUnits.ManagerIdentityId`, refus de cible `Archived`.
- **SEC-14 (`RevokeSessionAsync`) :** Révocation ciblée sur `RefreshToken.SessionId == session.Id` sans affecter les autres sessions de l'utilisateur.
- **Tests :** `8/8` Unit, **`24/24`** Integration PostgreSQL 18, `0` erreur lint, `17/17` Frontend, `vite build` OK.

## [2.1.0-vague1-vague2-remediation] — 2026-12-06
### Security & Fixed
- **Vague 1 (P0) :** `SEC-01` (ownership & RBAC live sur `AuthSessions`), `SEC-02` (chiffrement `DataProtection` TOTP + `PersistKeysToFileSystem`, anti-rejeu `LastUsedTimeStep`, recovery codes usage unique, UI `LoginPage.tsx` `MFA_REQUIRED`), `SEC-03` (`IamLegacySyncService` temps réel `User`/`Employee` ↔ `Person`/`Identity`/`Account` + révocation sessions/tokens à la désactivation).
- **Vague 2 (P1) :** `SEC-04` (`[RequirePermission()]` sur `/auth/me`, `/change-password`, `/settings/*`, `/notifications*`), `SEC-05` (claim `sid` dans JWT + vérification `AuthSession.RevokedAt == null`), `SEC-06` (validation stricte des scopes OAuth2 dans `OidcTokenController`), `SEC-07` (vérification `ApproverRoleId` dans `DecideAccessRequestAsync`, `RowVersion`/`xmin` sur `AccessRequest`/`Identity`/`Account`, index unique `Person(OrganizationId, PrimaryEmail)`).
- **IGA & Identity Core :** Liaison `IdentityEntitlement` → `AuthorizationEngineService.EvaluateAccessAsync`, fusion transactionnelle complète `MergeIdentitiesAsync`, 9 validateurs FluentValidation + `FluentValidationActionFilter`.
- **Tests :** `6/6` Unit, **`19/19`** Integration PostgreSQL 18, `0` vulnérabilité NuGet, `0` erreur lint, `17/17` Frontend, `vite build` OK.

## [2.0.0-unified-iam] — 2026-12-06
### Added
- **Lot 0 — Architecture :** `docs/unified-iam/AYO_UNIFIED_IAM_ARCHITECTURE.md` et `AYO_UNIFIED_IAM_ROADMAP.md`.
- **Lot 1 — Identity Core, Directory & Accounts :** Entités `Person`, `Identity`, `IdentityAttribute`, `IdentityHistoryEntry`, `OrganizationUnit`, `Account`, `AccountAssignment`, backfill automatique via `IamBootstrapService`, migration `AddIamIdentityCoreDirectoryAccounts`, API `/api/v1/iam/*`, écran `IamIdentityDirectoryPage.tsx`.
- **Lot 2 — Authorization Engine & Révocation Temps Réel :** Entités `IamGroup`, `IamGroupMember`, `IamGroupRole`, `IamUserRole`, `ResourceDefinition`, `ActionDefinition`, `AccessPolicy`, `PolicyDecisionLog`, réévaluation serveur temps réel dans `RequirePermissionAttribute` (fin de la confiance aveugle aux claims JWT), migration `AddIamAuthorizationEngine`, écran `IamAuthorizationPage.tsx`.
- **Lot 3 — Auth Enterprise :** `AuthSession` avec révocation, MFA TOTP (`Otp.NET`), Passkeys metadata, `OpenIddict` `7.10.1` (`/connect/token` Client Credentials), migration `AddIamEnterpriseAuthAndOpenIddict`, écran `IamAuthSecurityPage.tsx`.
- **Lots 4 & 5 — Applications & Gouvernance IGA/SoD :** `ConnectedApplication`, `ApplicationEntitlement`, `IdentityEntitlement`, `SoDConstraint`, `AccessRequest` multi-niveaux, `CertificationCampaign`, `AccessReviewItem`, migration `AddIamApplicationsAndGovernance`, écran `IamAppsAndGovernancePage.tsx`.
- **Lots 6 & 7 — Provisioning SCIM 2.0 & Accès Physiques :** Endpoints `/scim/v2/ServiceProviderConfig` & `/scim/v2/Users` (RFC 7643/7644) authentifiés par `ScimToken` SHA-256, `ConnectorConfig`, `ProvisioningJob` idempotent, `AccessPoint`, `PhysicalAccessGrant`, `PhysicalAccessEvent`, migration `AddIamProvisioningScimAndPhysicalAccess`, écran `IamProvisioningAndPhysicalPage.tsx`.
- **Lot 8 — Vérification :** `6/6` tests unitaires, `12/12` tests d'intégration PostgreSQL 18, `0` vulnérabilité NuGet, `npm run lint` (`0` erreur), `17/17` tests frontend, `vite build` réussi.

## [1.2.1-final-closure] — 2026-12-05
### Added
- Test d'intégration PostgreSQL 18 couvrant les domaines essentiels restants (`RemainingEssentialDomains_WorkOverHttpAgainstPostgreSql`, total `7/7 PASS`).
- Livrables de clôture : [AYO_FINAL_COMPLETION_REPORT.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/AYO_FINAL_COMPLETION_REPORT.md) et [AYO_PRODUCTION_DEPLOYMENT_CHECKLIST.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/AYO_PRODUCTION_DEPLOYMENT_CHECKLIST.md).

## [1.2.0-closure] — 2026-12-05
### Added
- Audit Release Readiness ([AYO_RELEASE_READINESS_REPORT.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/AYO_RELEASE_READINESS_REPORT.md)) et matrice d'état des fonctionnalités ([AYO_FEATURE_COMPLETION_MATRIX.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/AYO_FEATURE_COMPLETION_MATRIX.md)).
- Consolidation de l'ensemble des rapports techniques dans [AYO_BACKEND_MASTER_REPORT.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/AYO_BACKEND_MASTER_REPORT.md).
- Synchronisation documentaire de clôture (`CURRENT_STATE.md`, `09_TASK.md`).

## [1.1.1-walkin-fix] — 2026-12-05
### Fixed
- Correction du parcours `VisitorCreateWizardPage.tsx` (création visiteur + passage immédiat walk-in) via `createVisitorAsync` / `createWalkInVisitAsync` et `executeVisitorAndOptionalWalkIn` : utilisation exclusive de l'ID PostgreSQL définitif et reprise sûre sans doublon en cas d'échec partiel.
- Ajout de 6 tests unitaires (`visitorWalkInFlow.test.ts`, total frontend 17/17 PASS) et validation Playwright E2E + PostgreSQL 18 (`0` erreur HTTP).

## [1.1.0-stabilization] — 2026-12-04
### Added
- Migration complète du backend vers **.NET 10 LTS** (`net10.0`, EF Core `10.0.0`, Npgsql `10.0.0`, `Dockerfile` `10.0`).
- Endpoint `POST /api/v1/invitations/{id}/duplicate` et intégration complète des mutations frontend (`useAppStore.ts`, `KioskApp.tsx`, `ConfirmInvitationPage.tsx`).
- Tests de sécurité multi-organisations et scoping Kiosk dans `Ayo.IntegrationTests`.
- Rapports de stabilisation : `STABILIZATION_AUDIT.md`, `FRONTEND_BACKEND_INTEGRATION_MATRIX.md`, `SECURITY_VALIDATION_REPORT.md`, `DATABASE_INTEGRATION_TEST_REPORT.md`, `STABILIZATION_FINAL_REPORT.md`.

### Fixed
- Résolution du build Vite (`react-is@^19.0.0` ajouté pour `recharts`).
- Correction de la fuite inter-tenant dans `PublicKioskService.GetKioskBootstrapAsync`.
- Défense en profondeur `OrganizationId` dans les services `Application` et blocage d'élévation `super_admin` dans `AdminService`.
- Désactivation en production de `AutoStartWatcher` (`?autostart=1`) et de la connexion rapide sans mot de passe (`LoginPage.tsx`).
- Suppression de `Microsoft.AspNetCore.OpenApi 10.0.0` (conflit `Microsoft.OpenApi 2.0.0` / avis `GHSA-v5pm-xwqc-g5wc`).
