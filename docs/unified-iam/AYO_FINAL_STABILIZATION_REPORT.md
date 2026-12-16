# AYO UNIFIED IAM — RAPPORT FINAL DE STABILISATION & VALIDATION INDÉPENDANTE

**Date :** 2026-12-14  
**Socle Technique :** ASP.NET Core 10 LTS (`net10.0`, EF Core `10.0.0`, Npgsql `10.0.0`), PostgreSQL `18.4`, `OpenIddict 7.10.1`, `Fido2.AspNet 4.3.3`, `Otp.NET 1.4.1`, `Microsoft.Bcl.Cryptography 10.0.16`, React `19.0.1`, TypeScript `7.0.2`, Vite `8.4.1`, Zustand `5.1.0`.

---

## 1. ÉTAT RÉEL DU DÉPÔT

- Architecture **Modular Monolith** intacte (`Ayo.Domain`, `Ayo.Application`, `Ayo.Infrastructure`, `Ayo.Persistence`, `Ayo.Api`) avec `9` migrations PostgreSQL additives non destructives (aucune nouvelle migration créée).
- Frontend **React 19 + TypeScript + Vite + Zustand** préservé sans modification du design system, des layouts ou de la navigation.
- Toutes les validations ont été exécutées exclusivement sur environnement isolé (PostgreSQL `18.4` sur `:5433`, certificats `.pfx` temporaires, navigateur Chrome headless local).

---

## 2. CONTRÔLES EXÉCUTÉS ET RÉSULTATS

### Phase 1 — Audit Indépendant du Socle
| Contrôle | Statut | Preuve |
|---|---|---|
| Isolation multi-tenant & fuite inter-organisation | **PASS** | `MultiTenantIsolation_And_KioskScoping_BlockCrossOrgAccess`, `Vague1_Sec01`, `FinalAudit_NegativeSecurity_...` (`30/30` PG 18) |
| Autorisation serveur & réévaluation à chaque requête | **PASS** | `Vague2_Sec04_Sec05_...`, `IamAuthorizationEngine_PolicyEvaluation_...` |
| Sessions, JWT `sid`, refresh tokens & révocation immédiate | **PASS** | `Vague2_1_Sec10_Sec14_...`, `Vague2_1_Sec11_...`, test multi-instance (`200` -> `403` après révocation sur nœud B) |
| MFA TOTP, anti-rejeu & recovery codes à usage unique | **PASS** | `Vague1_Sec02_...`, `DataProtectionSecretProtector.cs` (zéro fallback en clair), E2E Chrome #7/#8/#9 |
| WebAuthn : origine/RPID, challenge, signature, SignCount, révocation | **PASS** | `LotC_WebAuthnChallenge_...`, `FinalAudit_NegativeSecurity_...` (rejeu), E2E Chrome #4/#5/#6 (CDP virtual authenticator) |
| OIDC : PKCE `S256`, `redirect_uri`, scopes, `state`, `nonce`, tokens | **PASS** | `LotC_OidcDiscovery_Jwks_And_AuthCodePkceFlow_WorkOverHttp`, `FinalAudit_NegativeSecurity_...` |
| SCIM 2.0 : auth, tenant isolation, PATCH, ETag, If-Match, idempotence | **PASS** | `LotD_Scim2Complete_UsersAndGroups_FilterPaginationETag_WorkOverHttp` |
| IGA : séparation responsabilités, anti-auto-approbation, SoD, concurrence | **PASS** | `Vague2_Sec07_...`, `P1_RoleSoD_ApprovalDelegation_...` |
| Identity Merge : intégrité des relations & zéro orphelin | **PASS** | `Vague2_1_Sec13_MergeIdentities_DeduplicatesEntitlements_And_MigratesSecondaryRefs` |
| Audit logs : absence de secrets/tokens exposés | **PASS** | Inspection `AuditAndNotificationServices.cs` (`AuditService.Record`) et `GlobalExceptionMiddleware.cs` (erreurs 500 génériques hors Dev) |

### Phase 2 — Validation Infrastructure (Environnement Isolé)
| Contrôle | Statut | Preuve exacte |
|---|---|---|
| Fail-fast sans certificats OpenIddict (`Production`) | **PASS** | `DataProtection:CertificatePath` présent mais `OpenIddict:SigningCertPath` absent -> arrêt immédiat (`MSG_MATCH=True`) |
| Rotation certificats OpenIddict (`PreviousSigningCertPath` / `PreviousEncryptionCertPath`) | **PASS** | `GET /.well-known/jwks` retourne **`JWKS_ROTATION_KEY_COUNT=2`** (nouvelle clé + clé précédente) |
| En-têtes Reverse Proxy (`UseForwardedHeaders`) | **PASS** | Requête avec `X-Forwarded-Proto: https` -> `/.well-known/openid-configuration` émet `issuer=https://127.0.0.1:5056/` |
| CORS restrictif | **PASS** | `Origin: https://ayo.enterprise.local` -> `Access-Control-Allow-Origin` présent ; `https://evil.example` -> absent |
| Multi-instances (`:5056` + `:5057` partageant PG 18 & `DataProtection:KeysPath`) | **PASS** | Login sur A -> `/auth/me` sur B (`200`) -> révocation session sur B -> `/auth/me` sur A rejeté (`403`) |
| Sauvegarde & Restauration PostgreSQL 18 (`pg_dump -Fc` -> `pg_restore`) | **PASS** | Restauration dans `ayo_vms_restore_test` : `Users=17/17`, `Identities=28/28` |

---

## 3. DÉFAUTS DÉCOUVERTS ET CORRECTIONS APPLIQUÉES

1. **Absence de `UseForwardedHeaders` dans [Program.cs](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/backend/src/Ayo.Api/Program.cs) :** Derrière un reverse proxy terminant TLS, le schéma `https` n'était pas propagé à OpenIddict. **Correction :** Ajout de `app.UseForwardedHeaders(...)` (`XForwardedFor | XForwardedProto`) avec configuration `ReverseProxy:KnownProxies` / `ReverseProxy:TrustForwardedHeaders` (utilisant `KnownIPNetworks.Clear()`, zéro warning de dépréciation).
2. **Absence de fenêtre de rotation de certificats OpenIddict dans [Program.cs](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/backend/src/Ayo.Api/Program.cs) :** Un seul certificat actif était chargeable. **Correction :** Support optionnel de `OpenIddict:PreviousSigningCertPath` et `OpenIddict:PreviousEncryptionCertPath` pour exposer 2 clés simultanément dans JWKS durant la rotation.

---

## 4. RÉSULTATS AVANT / APRÈS (PHASE 4)

| Suite | Référence (13/12/2026) | Exécution finale (14/12/2026) | Comparaison |
|---|---|---|---|
| `dotnet build backend/Ayo.sln` | `0` erreur | `0` erreur (`1` warning préexistant `NU1510`) | Identique |
| `Ayo.UnitTests` | `8/8 PASS` (`827 ms`) | **`8/8 PASS`** (`943 ms`) | Identique |
| `Ayo.IntegrationTests` (PG 18) | `30/30 PASS` (`43,68s`) | **`30/30 PASS`** (`55s`) | Identique |
| Scan NuGet | `0` vulnérabilité (7 projets) | **`0` vulnérabilité** (7 projets) | Identique |
| Frontend `npm run lint` | `0` erreur TS | **`0` erreur TS** | Identique |
| Frontend `npx tsx --test` | `17/17 PASS` (`5,90s`) | **`17/17 PASS`** (`6,49s`) | Identique |
| Frontend `npm run build` | `vite build` OK (`5,97s`) | **`vite build` OK** (`6,79s`, `2529` modules) | Identique |
| Playwright E2E Chrome | `10/10 PASS` (`17s`) | **`10/10 PASS`** (`35s`, démarrage serveurs inclus) | Identique |

---

## 5. INTÉGRATIONS RÉELLEMENT TESTÉES VS DÉPENDANCES EXTERNES RESTANTES

- **Testées réellement localement / en intégration HTTP :** PostgreSQL `18.4`, OpenIddict (`Authorization Code + PKCE S256`, `Discovery`, `JWKS`, `UserInfo`, `EndSession`, rotation 2 clés), WebAuthn/FIDO2 (`Fido2 4.3.3` + navigateur Chrome CDP), MFA TOTP + Recovery Codes, SCIM 2.0 Inbound & Outbound HTTP.
- **Dépendances externes restantes (NON testées sur systèmes tiers réels) :**
  - **Active Directory / LDAP / Microsoft Entra ID :** statut `ExternalDependencyRequired` (nécessite annuaire/tenant client réel).
  - **SAML 2.0 :** **NON IMPLÉMENTÉ**.
  - **SMTP / SMS :** contrats applicatifs uniquement (aucun envoi réel testé).
  - **PACS / OSDP / Wiegand :** couche logicielle et API testées ; aucun contrôleur matériel physique raccordé.

---

## 6. RISQUES DE SÉCURITÉ RÉSIDUELS & CHECKLIST DÉPLOIEMENT

- **Risques résiduels :** dépendance au provisionnement PKI/KMS cible, absence de pentest externe indépendant à ce stade, et absence de test d'interopérabilité avec un IdP/SP ou annuaire tiers réel.
- **Checklist de déploiement client :** détaillée dans [AYO_PRODUCTION_READINESS_CHECKLIST.md](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/docs/unified-iam/AYO_PRODUCTION_READINESS_CHECKLIST.md) (certificats `.pfx` + rotation `Previous*CertPath`, `DataProtection:KeysPath` partagé entre nœuds, `ReverseProxy:KnownProxies`, TLS 1.2+, sauvegardes `pg_dump`/WAL et test de restauration RPO/RTO).

---

## 7. VERDICT FINAL

**Verdict :** **`PREPRODUCTION READY`**

**Justification par les preuves :**
- Le socle applicatif, sécuritaire, cryptographique et d'infrastructure locale est entièrement vérifié (`8/8` unitaire, `30/30` intégration PG 18, `17/17` frontend, `10/10` E2E Chrome WebAuthn, `0` vulnérabilité NuGet, fail-fast `Production`, rotation OpenIddict JWKS à 2 clés, multi-instances avec révocation immédiate cross-nœud, `pg_dump`/`pg_restore` vérifié).
- Le statut **`PRODUCTION READY`** n'est volontairement **pas** revendiqué sans (1) le provisionnement des secrets/certificats/TLS/backups sur l'infrastructure cible, (2) les tests d'interopérabilité sur les systèmes externes réels du client (`AD`/`LDAP`/`Entra ID`/`SMTP`/PACS si utilisés) et (3) un pentest externe sur l'environnement déployé.
