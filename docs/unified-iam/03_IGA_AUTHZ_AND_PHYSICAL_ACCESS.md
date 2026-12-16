# AYO UNIFIED IAM — IGA, AUTHORIZATION ENGINE & PHYSICAL ACCESS

## 1. Moteur d'Autorisation (`AuthorizationEngineService`)
- **Deny-by-default** : aucune politique `Allow` correspondante → `Deny`. Tout `Deny` prioritaire l'emporte.
- **RBAC + Groupes + Expirations** : rôles directs (`User.RoleId`), rôles temporaires (`IamUserRoles`), rôles hérités via `IamGroups`.
- **ABAC** : `MaxRiskLevel`, `AllowedSiteId`, `RequireBusinessHours` (7h–20h UTC), `RequiredAttributeKey` / `RequiredAttributeValue` sur `IdentityAttributes`.
- **ReBAC** : `RequireManagerOfTarget` vérifie la relation hiérarchique (`Identity.ManagerIdentityId` ou `OrganizationUnit.ManagerIdentityId`).
- **Liaison IGA** : toute ressource liée à une `ConnectedApplication` exige un `IdentityEntitlement` actif et non expiré.
- **Session stricte (`SEC-11`)** : tout JWT utilisateur exige un claim `sid` lié à une `AuthSession` non révoquée et non expirée, ainsi que `User.Active == true` et `Identity.Status == "Active"`.

## 2. Gouvernance IGA & Cycle de vie JML
- **Demandes d'accès (`AccessRequest`) :** types `ApplicationEntitlement`, `Role`, `Permission`, `TemporaryAccess`, annulation (`/cancel`), workflow multi-niveaux (`OrgAdmin` puis `SecurityOfficer`), anti-auto-approbation, délégation temporaire (`ApprovalDelegation`), contrôle concurrence optimiste (`RowVersion` → HTTP `409`).
- **SoD (`SoDConstraint`) :** règles bloquantes ou warning sur entitlements (`EnsureNoBlockingSoDAsync`) et sur rôles (`AssignRoleToUserAsync`).
- **Certification :** campagnes périodiques (`CertificationCampaign`), décisions `Certified`/`Revoked` (révocation immédiate de l'`IdentityEntitlement`), escalade (`/escalate`).
- **JML :** `MoveIdentityAsync` (mobilité OU/Manager) et `OffboardIdentityAsync` (révocation atomique entitlements, accès physiques, comptes, sessions et refresh tokens).

## 3. Physical Access & Visitor Management
- Socle Visitor Management préservé intégralement (`Visitors`, `Visits`, `Invitations`, `Approvals`, `Badges`, `Sites`, `Restrictions`, `Incidents`, `Kiosk`, `Public`).
- `AccessPoint`, `PhysicalAccessGrant` (validité + jours autorisés `AllowedDaysCsv` + plage horaire `StartHourUtc`/`EndHourUtc` + vérification statut `Badge` & `Identity`) et `PhysicalAccessEvent`.
- *Note matérielle :* l'évaluation est logicielle/API ; aucun contrôleur matériel OSDP/Wiegand physique n'est intégré dans l'environnement local.
