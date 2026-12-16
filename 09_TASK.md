# 09_TASK.md — SUIVI AYO UNIFIED IAM (LOTS 0 → 8)

- [x] Lot 0 : Architecture & Fondations (`AYO_UNIFIED_IAM_ARCHITECTURE.md`, `AYO_UNIFIED_IAM_ROADMAP.md`)
- [x] Lot 1 : Identity Core, Directory & Accounts (`Person`, `Identity`, `OrganizationUnit`, `Account`, backfill `User`/`Employee`, UI `/app/iam/directory`)
- [x] Lot 2 : Authorization Engine & Révocation Effective (`IamGroup`, `IamUserRole`, `AccessPolicy`, `PolicyDecisionLog`, réévaluation serveur temps réel dans `RequirePermissionAttribute`, UI `/app/iam/authorization`)
- [x] Lot 3 : Authentication Enterprise (`AuthSession`, MFA TOTP via `Otp.NET`, Passkeys metadata, `OpenIddict` OAuth 2.0 `/connect/token`, UI `/app/iam/auth`)
- [x] Lot 4 : Applications & Resource Catalog (`ConnectedApplication`, `ApplicationEntitlement`, `IdentityEntitlement`)
- [x] Lot 5 : Access Governance / IGA & SoD (`AccessRequest` multi-niveaux, `SoDConstraint` bloquant, `CertificationCampaign`, `AccessReviewItem`, UI `/app/iam/governance`)
- [x] Lot 6 : Provisioning & SCIM 2.0 (`ScimToken`, `ConnectorConfig`, `ProvisioningJob`, endpoints `/scim/v2/Users` RFC 7643/7644)
- [x] Lot 7 : Physical Access Unification (`AccessPoint`, `PhysicalAccessGrant`, `PhysicalAccessEvent`, UI `/app/iam/provisioning-physical`)
- [x] Lot 8 : Enterprise Hardening & Livraison (`12/12` intégration PG 18, `6/6` unitaires, `0` vulnérabilité NuGet, `17/17` frontend, `vite build`)
- [x] Vague 1 (P0) : `SEC-01` (Sessions IDOR), `SEC-02` (Cycle MFA TOTP complet), `SEC-03` (Synchro temps réel `User`/`Employee` ↔ IAM)
- [x] Vague 2 (P1) : `SEC-04`, `SEC-05` (`sid` JWT), `SEC-06` (Scopes OAuth2), `SEC-07` (`ApproverRoleId` + `xmin`), `IdentityEntitlement` → `AuthorizationEngine`, `MergeIdentities` complet, FluentValidation (`19/19` PG 18, `0` vuln. NuGet)
- [ ] Phase 3 & 4 (sur autorisation explicite) : Protocoles OIDC Auth Code + PKCE / WebAuthn / SCIM complet, Complétude UI & Pagination IAM, E2E Playwright MFA.
- [x] Vague 2.1 Security Hardening & Data Integrity (`SEC-08` à `SEC-14`, `8/8` Unit, `24/24` Integration PostgreSQL 18, `17/17` Frontend)
- [x] Lots A à M — Enterprise IAM (SEC-15, OIDC Auth Code+PKCE, FIDO2 WebAuthn, SCIM 2.0 complet, IGA/JML, ABAC/ReBAC, Physical schedules, Audit export, Frontend UX, `8/8` Unit, `28/28` Integration PG 18, `0` vulnérabilité NuGet)
- [ ] Phase Infrastructure Production (hors périmètre local) : Secrets, TLS 1.2+, Reverse Proxy, SAML 2.0 IdP/SP si requis, connecteurs matériels PACS réels, SMTP/SMS sortants.
