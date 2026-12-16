# AYO UNIFIED IAM — ARCHITECTURE, MODULES & MODÈLE DE DONNÉES

## 1. Architecture Globale (Modular Monolith)
- `Ayo.Domain` : Entités cœur (`Visitor`, `Visit`, `Invitation`, `Badge`, `Person`, `Identity`, `Account`, `OrganizationUnit`, `IamGroup`, `AccessPolicy`, `AuthSession`, `MfaEnrollment`, `OrgSecurityPolicy`, `ConnectedApplication`, `AccessRequest`, `SoDConstraint`, `CertificationCampaign`, `ApprovalDelegation`, `ScimToken`, `ConnectorConfig`, `ProvisioningJob`, `AccessPoint`, `PhysicalAccessGrant`, `PhysicalAccessEvent`).
- `Ayo.Application` : Services métier, validateurs FluentValidation, `AuthorizationEngineService`, `AuthService`, `WebAuthnService`, `IamIdentityService`, `IamAppsAndGovernanceService`, `IamProvisioningAndPhysicalService`, `IamLegacySyncService`.
- `Ayo.Infrastructure` : `JwtTokenService`, `DataProtectionSecretProtector` (`enc:v1:`), `Pbkdf2PasswordHasher`, `HmacQrTokenService`, `HttpTenantContext`, `AuditService`, `NotificationService`.
- `Ayo.Persistence` : `AppDbContext` (PostgreSQL 18 + OpenIddict 7.10.1 + Global QueryFilters `ITenantScoped`), `9` migrations additives, `DatabaseSeeder`, `IamBootstrapService`.
- `Ayo.Api` : Contrôleurs REST, `RequirePermissionAttribute`, `GlobalExceptionMiddleware`, `FluentValidationActionFilter`, `X-Correlation-Id`, Rate Limiting, CORS, Swagger.

## 2. Isolation Multi-Tenant
- Chaque entité métier implémente `ITenantScoped` (`OrganizationId`).
- Double barrière : `HasQueryFilter` EF Core dans `AppDbContext` + vérification explicite `OrganizationId == RequireOrg()` dans chaque service applicatif et dans `ScimV2Controller` (via `ScimToken`).
- Deux modes supportés : **SaaS multi-tenant** (plusieurs `Organizations` isolées) ou **déploiement dédié Enterprise** (1 `Organization` dédiée).
