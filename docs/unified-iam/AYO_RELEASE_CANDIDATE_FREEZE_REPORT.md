# AYO UNIFIED IAM — RELEASE CANDIDATE FREEZE & FINAL TECHNICAL GATE

**Release Candidate :** `ayo-unified-iam-v1.0.0-rc.1`  
**Date :** 2026-12-14  
**Socle Technique :** ASP.NET Core 10 LTS (`net10.0`, EF Core `10.0.0`, Npgsql `10.0.0`), PostgreSQL `18.4`, `OpenIddict 7.10.1`, `Fido2.AspNet 4.3.3`, `Otp.NET 1.4.1`, `Microsoft.Bcl.Cryptography 10.0.16`, React `19.0.1`, TypeScript `7.0.2`, Vite `8.4.1`, Zustand `5.1.0`.

---

## 1. REVERSE PROXY & CONFIANCE RÉSEAU ([Program.cs](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/backend/src/Ayo.Api/Program.cs))

- **Configuration auditée :** `ForwardedHeadersOptions` limite les en-têtes traités à `ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto` (`X-Forwarded-Host` n'est pas accepté par défaut).
- **Confiance réseau (`KnownProxies` / `KnownIPNetworks`) :**
  - Par défaut, ASP.NET Core ne fait confiance qu'au loopback (`127.0.0.1`, `::1`).
  - Si `ReverseProxy:KnownProxies` ou `ReverseProxy:KnownNetworks` (CIDR, ex. `10.0.0.0/8`) est renseigné, seules ces adresses/plages sont approuvées (`KnownIPNetworks` et `KnownProxies` par défaut sont remplacés par la liste explicite).
  - `ReverseProxy:TrustForwardedHeaders=true` ne vide la liste de confiance **que** si aucune liste `KnownProxies`/`KnownNetworks` n'est fournie ; son usage est réservé aux réseaux privés isolés par pare-feu.
- **Test explicite d'en-têtes forgés depuis une source non approuvée :**
  - Instance démarrée avec `ReverseProxy:KnownProxies:0=10.99.99.99` (rendant `127.0.0.1` non approuvé) et requête envoyée avec `X-Forwarded-Proto: https`, `X-Forwarded-Host: evil.attacker.com`, `X-Forwarded-For: 1.2.3.4` vers `/.well-known/openid-configuration`.
  - **Résultat observé :** `FORGED_PROXY_ISSUER=http://127.0.0.1:5056/` — Les en-têtes forgés ont été **ignorés**.
- **HSTS & TLS :** `app.UseHsts()` ajouté hors `Development` ; la terminaison TLS 1.2/1.3 est assurée par le reverse proxy frontal.

---

## 2. ROTATION CRYPTOGRAPHIQUE (SIGNING + ENCRYPTION)

Test exécuté de bout en bout sur `Ayo.Api.dll` en mode `ASPNETCORE_ENVIRONMENT=Production` avec client confidentiel OIDC (`client_credentials`, `scope=ayo.api`) :

| Phase | Configuration certificats | Résultat exact observé |
|---|---|---|
| **1. Avant rotation** | `sign1` + `enc1` | `TOKEN1_BEFORE_ROTATION_ACTIVE=True` |
| **2. Fenêtre de recouvrement** | `sign2` + `enc2` (actifs) + `PreviousSigningCertPath=sign1` + `PreviousEncryptionCertPath=enc1` | `ROTATION_OVERLAP_JWKS=2` (`sign2` + `sign1` dans `/.well-known/jwks`), `TOKEN1_ACTIVE=True`, `TOKEN2_ACTIVE=True` |
| **3. Retrait ancien certificat** | `sign2` + `enc2` uniquement (après expiration des anciens jetons) | `ROTATION_RETIRED_JWKS=1`, `TOKEN1_ACTIVE=False`, `TOKEN2_ACTIVE=True` |

**Règle d'exploitation :** Ne retirer `PreviousSigningCertPath` / `PreviousEncryptionCertPath` qu'après expiration de la durée de vie maximale des jetons émis sous l'ancien certificat ; conserver `DataProtection:KeysPath` sur stockage persistant chiffré pour préserver le déchiffrement des secrets TOTP et connecteurs existants.

---

## 3. SAUVEGARDE & RESTAURATION COMPLÈTE POSTGRESQL 18

- **Commandes exécutées :** `pg_dump -h 127.0.0.1 -p 5433 -U postgres -Fc -f ayo_rc.dump ayo_vms_test` puis `pg_restore -h 127.0.0.1 -p 5433 -U postgres -d ayo_vms_rc_restore --no-owner ayo_rc.dump`.
- **Vérifications schéma & intégrité sur `ayo_vms_rc_restore` :**
  - `RESTORE_SCHEMA tables=72 fks=13 idx=142 seq=0` (toutes les clés primaires utilisent des identifiants chaîne/GUID).
  - `RESTORE_COUNTS=2|17|28|20|6|5|2|148` (`Organizations=2`, `Users=17`, `Identities=28`, `Accounts=20`, `Visitors=6`, `Visits=5`, `PhysicalAccessGrants=2`, `ActivityLogs=148`).
  - Intégrité relationnelle (`Users JOIN Identities JOIN Organizations`) : `REL_JOIN_USERS=17` (zéro orphelin).
  - **Démarrage applicatif sur la base restaurée :** `Ayo.Api.dll` démarré en `Production` sur `ayo_vms_rc_restore`, authentification admin + `GET /api/v1/visitors` → **`200 OK`** (`RESTORE_APP_BOOT_LOGIN_VISITORS_STATUS=200`).
- **Limites RPO/RTO :** Les mesures locales valident la cohérence d'un dump logique (`pg_dump`/`pg_restore`) sur volume de démonstration ; les objectifs réels **RPO/RTO** en production dépendent de la bande passante disque/réseau cible, de l'archivage continu WAL (PITR) et de la volumétrie client.

---

## 4. DÉPENDANCES, CORRECTION `NU1510` & QUALITÉ

- **Analyse `NU1510` :** `Ayo.Api.csproj` déclarait explicitement `<PackageReference Include="System.Security.Cryptography.Xml" Version="10.0.15" />`, déjà fourni automatiquement par le framework partagé `net10.0` et géré via `Ayo.Persistence.csproj`.
- **Correction minimale :** Suppression de la ligne redondante dans [Ayo.Api.csproj](file:///c:/Users/DELL/ALL_PROJECTS/Future-Projects/Ayo-Visitor-Management-App/backend/src/Ayo.Api/Ayo.Api.csproj) suivie de `dotnet restore backend/Ayo.sln`.
- **Résultats finaux après toutes modifications :**
  - `dotnet build backend/Ayo.sln -m:1 /p:UseSharedCompilation=false --no-restore` : **`0` avertissement, `0` erreur**.
  - `dotnet list backend/Ayo.sln package --vulnerable --include-transitive --no-restore` : **`0` vulnérabilité** sur les 7 projets.
  - `Ayo.UnitTests` : **`8/8 PASS`** (`846 ms`).
  - `Ayo.IntegrationTests` (PostgreSQL `18.4`) : **`30/30 PASS`** (`40 s`).
  - Frontend (`npm run lint`, `npx tsx --test`, `npm run build`) : **`0` erreur TS**, **`17/17 PASS`**, **`vite build` OK**.
  - E2E Chrome Playwright (`e2e/ayo-enterprise-e2e.mjs`) : **`10/10 PASS`**.

---

## 5. DOSSIER RELEASE CANDIDATE (`v1.0.0-rc.1`)

### A. Inventaire des dépendances principales
- **Backend :** `.NET 10 LTS` (`net10.0`), `EF Core 10.0.0`, `Npgsql.EntityFrameworkCore.PostgreSQL 10.0.0`, `OpenIddict.AspNetCore 7.10.1`, `Fido2.AspNet 4.3.3`, `Otp.NET 1.4.1`, `FluentValidation 12.2.0`, `Microsoft.Bcl.Cryptography 10.0.16`, `System.Security.Cryptography.Pkcs 10.0.15`, `System.Security.Cryptography.Xml 10.0.15` (via `Ayo.Persistence`).
- **Frontend :** `React 19.0.1`, `React Router 7.18.5`, `Zustand 5.1.0`, `TypeScript 7.0.2`, `Vite 8.4.1`, `Lucide React 0.546.0`, `Recharts 3.10.1`.

### B. Configuration & variables d'environnement obligatoires (`Production`)
- `ASPNETCORE_ENVIRONMENT=Production`
- `ConnectionStrings__DefaultConnection` (`Host=...;Port=5432;Database=...;Username=...;Password=...;SSL Mode=Require`)
- `Jwt__SigningKey` (≥ 64 octets aléatoires), `Qr__HmacKey` (≥ 64 octets aléatoires)
- `OpenIddict__SigningCertPath` + `OpenIddict__SigningCertPassword` (et optionnellement `OpenIddict__PreviousSigningCertPath` / `PreviousSigningCertPassword`)
- `OpenIddict__EncryptionCertPath` + `OpenIddict__EncryptionCertPassword` (et optionnellement `OpenIddict__PreviousEncryptionCertPath` / `PreviousEncryptionCertPassword`)
- `DataProtection__CertificatePath` + `DataProtection__CertificatePassword` (ou `DataProtection__UseWindowsDpapi=true` sous Windows) + `DataProtection__KeysPath` (volume persistant chiffré partagé multi-nœuds)
- `ReverseProxy__KnownProxies__0` / `ReverseProxy__KnownNetworks__0`
- `Cors__AllowedOrigins__0`, `WebAuthn__ServerDomain`, `WebAuthn__Origins__0`

### C. Procédures Déploiement, Rollback & Sauvegarde/Restauration
- **Déploiement :** Provisionner PostgreSQL 18 + volume `DataProtection:KeysPath` + certificats `.pfx` → appliquer les `9` migrations EF Core (`dotnet ef database update`) → démarrer `Ayo.Api` derrière reverse proxy TLS 1.2+/1.3 → vérifier `GET /health` (`200 Healthy`) et `GET /.well-known/openid-configuration`.
- **Rollback :** Arrêter les nœuds `v1.0.0-rc.1` → restaurer l'image/binaire précédent → en cas d'incident schéma, restaurer le snapshot `pg_dump -Fc` pris avant déploiement via `pg_restore --clean --if-exists --no-owner` → valider `/health` et intégrité des comptes. *(Les 9 migrations actuelles étant additives, aucun downgrade destructif automatique n'est exécuté.)*
- **Sauvegarde/Restauration :** `pg_dump -Fc` quotidien + archivage WAL ; test de restauration trimestriel sur base isolée avec contrôle des `72` tables, `13` FKs et démarrage applicatif.

### D. Matrice Disponibilité Fonctionnelle
- **Disponible et validé :** Identity Core (Person/Identity/Account/Merge/JML), RBAC/ABAC/ReBAC + révocation immédiate `sid` multi-nœuds, MFA TOTP + Recovery codes, WebAuthn FIDO2 Passkeys, OIDC Auth Code + PKCE `S256` (Discovery, JWKS, Token, UserInfo, Introspect, Revoke, EndSession), SCIM 2.0 Inbound & Outbound HTTP, IGA (Access Requests, délégations, multi-niveaux, SoD, campagnes), Physical Access logiciel & Visitor Management complet.
- **Indisponible / Dépendant d'environnement externe :** `SAML 2.0` (non implémenté), connecteurs `Active Directory` / `LDAP` / `Entra ID` (`ExternalDependencyRequired`), envoi réel `SMTP`/`SMS`, pilotage matériel de contrôleurs physiques `OSDP`/`Wiegand`, pentest externe indépendant.

---

## 6. STATUT FINAL RELEASE CANDIDATE

**Statut :** **`RC ACCEPTED FOR PILOT`**

Le socle `ayo-unified-iam-v1.0.0-rc.1` satisfait l'ensemble des gates techniques, cryptographiques, multi-instances, de non-régression et de sauvegarde/restauration PostgreSQL 18 pour un **déploiement pilote contrôlé**. L'ouverture en production générale reste subordonnée au provisionnement de l'infrastructure cible, à la validation sur environnements externes réels si requis par le client, et à un pentest externe indépendant.
