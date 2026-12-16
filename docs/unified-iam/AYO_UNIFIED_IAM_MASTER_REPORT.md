# AYO UNIFIED IAM — RAPPORT MAÎTRE CONSOLIDÉ

**Date :** 2026-12-10  
**Socle Technique :** ASP.NET Core 10 LTS (`net10.0`, C#), EF Core `10.0.0`, Npgsql `10.0.0`, PostgreSQL `18.4`, `Otp.NET 1.4.1`, `OpenIddict 7.10.1`, React `19.0.1`, TypeScript `7.0.2`, Vite `8.4.1`, Zustand `5.1.0`  
**Architecture :** Modular Monolith évolutif (`Ayo.Domain`, `Ayo.Application`, `Ayo.Infrastructure`, `Ayo.Persistence`, `Ayo.Api`)  
**Statut Actuel :** **Lots 0–8 + Vague 1 (P0) + Vague 2 (P1) + Vague 2.1 (Hardening & Intégrité `SEC-08`..`SEC-14`) terminés et vérifiés** · **Phases 3 & 4 en attente d'autorisation**

---

## 1. Architecture, Migrations & Vérification des Réserves Vague 1

- **Modular Monolith :** `Ayo.Domain` → `Ayo.Application` → `Ayo.Persistence` / `Ayo.Infrastructure` → `Ayo.Api`, sans microservices prématurés.
- **Migrations PostgreSQL 18 additives (`8` migrations au total dans `backend/src/Ayo.Persistence/Migrations/`) :**
  1. `20261204231215_InitialCreate` (socle Visitor Management, 32 tables)
  2. `20261206021807_AddIamIdentityCoreDirectoryAccounts` (Lot 1)
  3. `20261206022759_AddIamAuthorizationEngine` (Lot 2)
  4. `20261206023702_AddIamEnterpriseAuthAndOpenIddict` (Lot 3)
  5. `20261206024326_AddIamApplicationsAndGovernance` (Lots 4 & 5)
  6. `20261206024733_AddIamProvisioningScimAndPhysicalAccess` (Lots 6 & 7)
  7. `20261206130506_AddMfaTotpLastUsedTimeStep` (Vague 1 `SEC-02`)
  8. `AddVague2SecurityConcurrencyAndConstraints` (Vague 2 `SEC-05`, `SEC-07`, `RowVersion` / unicité `Person`)
- **Vérification des 5 réserves Vague 1 :**
  1. **Persistance des clés `IDataProtector` :** `Program.cs` configure explicitement `AddDataProtection().SetApplicationName("Ayo.UnifiedIam").PersistKeysToFileSystem(...)` (`DataProtection:KeysPath`, défaut `App_Data/dpkeys`). *(En Production, monter un volume chiffré ou KMS sur ce chemin.)*
  2. **Aucun JWT / Refresh Token avant MFA :** Vérifié dans `AuthService.LoginAsync` — `IssueSessionAsync` et `SetRefreshCookie` ne sont appelés qu'après validation effective du code TOTP ou du code de récupération.
  3. **Nombre exact de migrations :** **8** migrations au total (`InitialCreate` + 7 migrations IAM/sécurité).
  4. **Scan NuGet relancé :** `0` vulnérabilité sur les 7 projets (`dotnet list backend/Ayo.sln package --vulnerable --include-transitive`).
  5. **Clarification révocation `AuthSessions` :** En Vague 1, la révocation d'une `AuthSession` seule ne bloquait pas encore les JWT actifs tant que `User.Active == true`. **`SEC-05` (Vague 2) résout désormais ce point** via le claim `sid` et la vérification `AuthSession.RevokedAt == null` en base.

---

## 2. Remédiations Appliquées & Vérifiées (Vague 1 P0 + Vague 2 P1)

| ID | Vague | Problème Initial | Fichiers & Méthodes Modifiés | Correction Appliquée | Test & Résultat |
|---|---|---|---|---|---|
| **`SEC-01`** | V1 (P0) | IDOR Sessions | `IamAuthEnterpriseService.cs` (`ListSessionsAsync`, `RevokeSessionAsync`) | Ownership strict `_tenant.UserId` + réévaluation live `iam.auth.manage`/`users.manage`. | `Vague1_Sec01_...` (**PASS** PG 18) |
| **`SEC-02`** | V1 (P0) | MFA TOTP incomplet | `DataProtectionSecretProtector.cs`, `IamAuthEnterpriseService.cs`, `AuthService.cs`, `LoginPage.tsx` | Secret chiffré au repos, anti-rejeu `LastUsedTimeStep`, recovery codes usage unique, étape TOTP UI. | `Vague1_Sec02_...` (**PASS** PG 18) |
| **`SEC-03`** | V1 (P0) | Synchro `User`/`Employee` différée | `IamLegacySyncService.cs`, `AdminService.cs`, `LocationAndPeopleService.cs` | Synchro temps réel `Person`/`Identity`/`Account` + révocation `AuthSessions`/`RefreshTokens` à la désactivation. | `Vague1_Sec03_...` (**PASS** PG 18) |
| **`SEC-04`** | V2 (P1) | Routes `[Authorize]` sans réévaluation DB | `AuthController.cs` (`/me`, `/change-password`), `AnalyticsAndAdminController.cs` (`/settings/*`), `SecurityAndNotificationsController.cs` (`/notifications*`) | Remplacement de `[Authorize]` par `[RequirePermission()]` (réévaluation serveur temps réel). | `Vague2_Sec04_Sec05_...` (**PASS** PG 18) |
| **`SEC-05`** | V2 (P1) | JWT actif utilisable après révocation `AuthSession` | `JwtTokenService.cs` (claim `sid`), `HttpTenantContext.cs`, `AuthService.cs` (`RefreshToken.SessionId`), `RequirePermissionAttribute.cs`, `AuthorizationEngineService.cs` | Vérification en base `AuthSession.RevokedAt == null && ExpiresAt > now` sur chaque requête API et lors du `/auth/refresh`. | `Vague2_Sec04_Sec05_...` (**PASS** PG 18) |
| **`SEC-06`** | V2 (P1) | Scopes OAuth2 non filtrés par client | `OidcTokenController.cs` (`Exchange`) | Intersection stricte des scopes demandés avec `Permissions.Prefixes.Scope` du client (`400 invalid_scope` sinon). | `Vague2_Sec06_...` (**PASS** PG 18) |
| **`SEC-07`** | V2 (P1) | Pas de contrôle `ApproverRoleId` ni concurrence optimiste | `IamAppsAndGovernanceService.cs`, `IamApplicationsAndGovernance.cs`, `IamIdentityCore.cs`, `AppDbContext.cs` | Vérification stricte `ApproverRoleId` (`org_admin`/`super_admin` étape 1, `security_officer` étape 2) + `RowVersion` (`xmin`) sur `AccessRequest`/`Identity`/`Account` + index unique `Person(OrganizationId, PrimaryEmail)`. | `Vague2_Sec07_...` (**PASS** PG 18) |
| **IGA → AuthZ** | V2 (P1) | `IdentityEntitlement` non vérifié par `AuthorizationEngine` | `AuthorizationEngineService.cs` (`EvaluateAccessAsync`) | Si `ResourceCode` correspond à une `ConnectedApplication` active, exige un `IdentityEntitlement` actif et non expiré. | `Vague2_Sec07_...` (**PASS** PG 18) |
| **Merge & Validation** | V2 (P1) | Fusion partielle & absence de validateurs IAM | `IamIdentityService.cs` (`MergeIdentitiesAsync`), `IamValidators.cs`, `FluentValidationActionFilter.cs` | Fusion transactionnelle complète (`Accounts`, `Attributes`, `GroupMembers`, `Entitlements`, `PhysicalGrants`, `Users`/`Employees`) + 9 validateurs FluentValidation actifs. | `Vague2_MergeIdentities_And_Validators_WorkOverHttp` (**PASS** PG 18) |

---

## 2 bis. Remédiations Vague 2.1 — Security Hardening & Data Integrity (`SEC-08` à `SEC-14`)

| ID | Problème Identifié (Audit 08/12) | Fichiers & Méthodes Modifiés | Correction Appliquée | Test & Résultat |
|---|---|---|---|---|
| **`SEC-08`** | Clés OpenIddict éphémères (`AddEphemeral*`) | `Program.cs` | Chargement de certificats X.509 persistants (`OpenIddict:SigningCertPath` / `EncryptionCertPath`), fail-fast hors `Development`/`Testing`. | `Vague2_1_Sec08_OpenIddictPersistentCertificates_SurviveHostRestart` (**PASS** PG 18) |
| **`SEC-09`** | Clés DataProtection non chiffrées au repos + fallback plaintext `Unprotect` | `Program.cs`, `ISecurityServices.cs`, `DataProtectionSecretProtector.cs`, `IamBootstrapService.cs` | `ProtectKeysWithCertificate` / `ProtectKeysWithDpapi` (fail-fast hors Dev/Testing), préfixe `enc:v1:`, suppression du fallback plaintext, migration idempotente `MigrateLegacyTotpSecretsAsync`. | `DataProtectionSecretProtector_*` (**PASS** `Ayo.UnitTests`) |
| **`SEC-10`** | `LogoutAsync` ne révoquait pas `AuthSession` | `AuthService.cs` (`LogoutAsync`) | Révocation transactionnelle et idempotente de l'`AuthSession` et des `RefreshTokens` liés à cette session uniquement. | `Vague2_1_Sec10_Sec14_...` (**PASS** PG 18) |
| **`SEC-11`** | `EvaluatePermissionAsync` tolérait l'absence de claim `sid` | `RequirePermissionAttribute.cs`, `AuthorizationEngineService.cs` | Exigence stricte d'un `sid` valide et actif (`401` si absent), sans impacter `SCIM`, `OpenIddict` ni `Public`. | `Vague2_1_Sec11_JwtWithoutSid_IsRejected_...` (**PASS** PG 18) |
| **`SEC-12`** | `RefreshAsync` ne vérifiait pas `Identity.Status` | `AuthService.cs`, `IamIdentityService.cs`, `IamProvisioningAndPhysicalService.cs` | Vérification `Identity.Status == "Active"` au login/refresh + révocation proactive des sessions/tokens sur suspension IGA et SCIM. | `Vague2_1_Sec12_SuspendedIdentity_BlocksRefreshAndLogin` (**PASS** PG 18) |
| **`SEC-13`** | `MergeIdentitiesAsync` sans déduplication d'entitlements ni refs secondaires | `IamIdentityService.cs` (`MergeIdentitiesAsync`) | Refus cible `Archived`, déduplication `IdentityEntitlements` & `PhysicalAccessGrants`, migration `AccessRequests`, `AccessReviewItems`, `OrganizationUnits.ManagerIdentityId`. | `Vague2_1_Sec13_MergeIdentities_...` (**PASS** PG 18) |
| **`SEC-14`** | `RevokeSessionAsync` révoquait tous les `RefreshTokens` de l'utilisateur | `IamAuthEnterpriseService.cs` (`RevokeSessionAsync`) | Filtrage strict sur `t.SessionId == session.Id` préservant les autres sessions de l'utilisateur. | `Vague2_1_Sec10_Sec14_...` (**PASS** PG 18) |

---

## 3. Matrice de Conformité Protocolaire (Post-Vague 2)

| Protocole / Standard | Capacité Attendue | Statut Réel | Détail Vérifié | Manques / Prochaines Étapes |
|---|---|---|---|---|
| **MFA TOTP (RFC 6238)** | Enrôlement, secret chiffré (`DataProtection`), `Otp.NET`, anti-rejeu, recovery codes, UI login | **IMPLEMENTED** *(E2E Playwright MFA à faire)* | Vérifié en intégration PG 18 (`Vague1_Sec02`) + lint/build frontend. | Rejeu E2E Playwright en Phase 4. |
| **OAuth 2.0 (RFC 6749 / 9700)** | Client Credentials Grant + validation stricte des scopes | **IMPLEMENTED** | `OpenIddict 7.10.1` (`/connect/token`) + `SEC-06` testés sur PG 18. | Certificat X.509 persistant en Production (hors Dev/Testing). |
| **OAuth 2.0 / OIDC (SSO Utilisateur)** | Authorization Code + PKCE, `/connect/authorize`, `/connect/userinfo`, Consentement, Introspection | **NOT IMPLEMENTED** | Hors périmètre Vague 1–2 (Phase 3 sur autorisation). | — |
| **Passkeys / WebAuthn (FIDO2)** | Attestation, origin/RP ID check, assertion signature, signCount | **NOT IMPLEMENTED** | Stockage métadonnées uniquement (Phase 3 sur autorisation). | — |
| **SCIM 2.0 (RFC 7643 / 7644)** | `ServiceProviderConfig`, `/scim/v2/Users` (`GET` list, `POST`, `PATCH`, `DELETE`) | **PARTIAL** | Testé sur PG 18 (`201`, `200`, `PATCH`, `204`, `401`). | Manque `GET /{id}`, `PUT /{id}`, `Schemas`, `ResourceTypes`, `Groups`, `filter`, pagination, `ETag`. |

---

## 4. Preuves d'Exécution Vérifiées (Post-Vague 2.1 — 10/12/2026)

| Suite / Commande | Environnement | Résultat | Détail Exact |
|---|---|---|---|
| `dotnet test backend/tests/Ayo.UnitTests` | `.NET 10 LTS` | **PASS (`8/8`, `4,42s`)** | Domaine, machines à états, QR HMAC, PBKDF2, `DataProtectionSecretProtector` (`SEC-09`) |
| `dotnet test backend/tests/Ayo.IntegrationTests` | PostgreSQL `18.4` (`127.0.0.1:5433`, `ayo_vms_test`) | **PASS (`24/24`, `3,77s`)** | 7 socle Visitor/Kiosk/Multi-tenant + 5 IAM Lots 1–7 + 3 Vague 1 + 4 Vague 2 + 5 Vague 2.1 (`SEC-08..14`) |
| `dotnet list backend/Ayo.sln package --vulnerable --include-transitive` | NuGet | **À traiter (`1` avis transitif)** | `0` vulnérabilité dans `Ayo.Domain`/`Ayo.Application` ; avis transitif `Microsoft.Bcl.Cryptography` `10.0.2` (High, `GHSA-jhxf-6qff-p2jg`) signalé dans `Infrastructure`/`Persistence`/`Api`/tests |
| `npm run lint` (`tsc --noEmit`) | TypeScript `7.0.2` | **PASS (`0` erreur)** | 0 erreur TypeScript |
| `npx tsx --test ...` | Node `tsx` | **PASS (`17/17`, `6,61s`)** | Non-régression store & Walk-In |
| `npm run build` (`vite build`) | Vite `8.4.1` | **PASS (`1m 53s`)** | Bundle `dist/` généré sans erreur (2528 modules) |

---

## 5. Prochaines Étapes (En Attente d'Autorisation)
- **Phase 3 (Validation & Décisions Protocoles) :** Arbitrage sur OIDC `Authorization Code + PKCE`, `Fido2NetLib` (WebAuthn) et complétude SCIM 2.0.
- **Phase 4 (Frontend & Complétude Fonctionnelle) :** Pagination IAM, formulaires UI manquants, E2E Playwright MFA.
- **Infrastructure Production :** Secrets, certificat X.509 OpenIddict, volume chiffré `DataProtection:KeysPath`, TLS 1.2+, `Cors__AllowedOrigins`, backups PostgreSQL, logs centralisés.
