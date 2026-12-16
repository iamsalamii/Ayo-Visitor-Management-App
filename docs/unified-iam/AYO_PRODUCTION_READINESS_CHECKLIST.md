# AYO UNIFIED IAM — CHECKLIST DE PRÉPARATION À LA PRODUCTION (ENTERPRISE)

**Date :** 2026-12-13  
**Périmètre :** Socle applicatif (`Ayo.Api` .NET 10 LTS + `PostgreSQL 18` + `React 19` SPA) et infrastructure d'exploitation cible.

---

## 1. PREUVES INFRASTRUCTURE VÉRIFIÉES EN ENVIRONNEMENT NON-PRODUCTIF

| Contrôle | Méthode de vérification | Résultat observé |
|---|---|---|
| **Fail-fast sans certificats (`ASPNETCORE_ENVIRONMENT=Production`)** | Lancement `dotnet run --no-build --no-launch-profile --project backend/src/Ayo.Api/Ayo.Api.csproj --urls "http://127.0.0.1:5056"` avec `ASPNETCORE_ENVIRONMENT=Production` sans certificat | **PASS** — Arrêt immédiat (`System.InvalidOperationException: DataProtection:CertificatePath (ou DataProtection:UseWindowsDpapi sous Windows) est obligatoire hors Development/Testing.`, exit code `-532462766`). Aucun fallback silencieux vers du stockage non chiffré. |
| **Démarrage `Production` avec certificats `.pfx` et clés** | Lancement `C:\Users\DELL\.dotnet\dotnet.exe exec backend/src/Ayo.Api/bin/Debug/net10.0/Ayo.Api.dll --urls http://127.0.0.1:5056` avec `ASPNETCORE_ENVIRONMENT=Production`, certificats `.pfx` temporaires (`OpenIddict:SigningCertPath`, `OpenIddict:EncryptionCertPath`, `DataProtection:CertificatePath`), `Jwt:SigningKey`, `Qr:HmacKey` et PostgreSQL 18 isolé (`:5433`) | **PASS** — `GET /health` → `200 Healthy` ; `GET /.well-known/openid-configuration` → `200` (`issuer` présent). |
| **Migrations PostgreSQL 18 (Scénario A — Base vierge `0 → 9`)** | Application séquentielle des 9 migrations sur base vierge `ayo_vms_mig_a` | **PASS** — `72` tables, `13` clés étrangères, `142` index créés sans erreur. |
| **Migrations PostgreSQL 18 (Scénario B — Mise à niveau `8 → 9`)** | Application `0 → 8` sur `ayo_vms_mig_b`, insertion `idn-mig-1` (`mig@test.example`), puis migration vers `9` (`AddEnterpriseIamPhase3Features`) | **PASS** — Donnée `idn-mig-1` préservée intacte ; tables `OrgSecurityPolicies` et `ApprovalDelegations` ajoutées sans perte de données. |

---

## 2. CHECKLIST OBLIGATOIRE AVANT MISE EN PRODUCTION CLIENT

### A. Cryptographie, Secrets & Certificats
- [ ] Générer des certificats X.509 dédiés (AC d'entreprise ou PKI interne) pour `OpenIddict:SigningCertPath` et `OpenIddict:EncryptionCertPath` (`.pfx`, mot de passe injecté via gestionnaire de secrets).
- [ ] Provisionner `DataProtection:CertificatePath` (ou activer KMS / Azure Key Vault / DPAPI selon l'hébergement) et stocker `DataProtection:KeysPath` sur un volume persistant chiffré partagé en cas de déploiement multi-instances.
- [ ] Injecter via coffre-fort de secrets (Vault / Key Vault / AWS Secrets Manager / Kubernetes Sealed Secrets) : `ConnectionStrings:DefaultConnection`, `Jwt:SigningKey` (≥ 64 octets aléatoires), `Qr:HmacKey` (≥ 64 octets), mots de passe `.pfx`.
- [ ] Documenter et tester la procédure de rotation des certificats OpenIddict (double clé transitoire JWKS) et des clés DataProtection sans invalider les secrets TOTP existants.

### B. Réseau, TLS & Reverse Proxy
- [ ] Terminer TLS 1.2 / TLS 1.3 sur reverse proxy (Nginx, Envoy, Traefik, Azure Front Door / Application Gateway) avec HSTS activé.
- [ ] Configurer les en-têtes transférés (`X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`) et restreindre les origines CORS aux domaines frontend légitimes.
- [ ] Restreindre l'accès réseau PostgreSQL 18 au seul réseau applicatif avec chiffrement TLS (`sslmode=require` / `verify-full`).

### C. Haute Disponibilité, Sauvegardes & Disaster Recovery (DR)
- [ ] Configurer PostgreSQL en mode répliqué/managé avec sauvegardes automatiques chiffrées (`pg_basebackup` / WAL archiving) et rétention conforme.
- [ ] Tester une restauration complète (`RTO` / `RPO`) sur environnement de préproduction avant ouverture.
- [ ] En déploiement multi-instances de `Ayo.Api`, partager le répertoire/stockage `DataProtection:KeysPath` et les certificats OpenIddict entre tous les nœuds.

### D. Observabilité, Logs & Sécurité Opérationnelle
- [ ] Collecter les logs structurés JSON avec corrélation `X-Correlation-Id` vers le SIEM / agrégateur (masquage des secrets vérifié).
- [ ] Superviser `/health` et les métriques HTTP/latence PostgreSQL, ainsi que les alertes sur échecs d'authentification répétés et erreurs de jobs de provisioning.
- [ ] Planifier un test d'intrusion (pentest) externe indépendant et un audit de conformité formel si une certification (SOC 2, ISO 27001, NIST) est visée.
