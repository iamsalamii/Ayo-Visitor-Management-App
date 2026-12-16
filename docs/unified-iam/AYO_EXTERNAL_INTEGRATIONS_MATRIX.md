# AYO UNIFIED IAM — MATRICE DES INTÉGRATIONS EXTERNES

**Date :** 2026-12-13  
**Principe de transparence :** Aucune intégration nécessitant un annuaire, fournisseur d'identité, passerelle ou matériel physique externe n'est déclarée opérationnelle sur environnement externe sans test réel sur cet environnement.

---

## 1. MATRICE DE STATUT DES INTÉGRATIONS EXTERNES

| Intégration / Connecteur | Implémenté dans AYO | Testé en intégration locale | Validé sur environnement externe | Prérequis & Configuration cible | Tests restant à exécuter en préproduction client |
|---|---|---|---|---|---|
| **SCIM 2.0 Server (Inbound)** (`/scim/v2/*`) | **OUI** | **OUI** (PG 18 HTTP `Users`, `Groups`, `PATCH`, `PUT`, `filter`, `ETag`, `If-Match`) | **NON** (testé avec client HTTP de test) | Token Bearer SCIM dédié par tenant, TLS 1.2+ | Test de synchronisation depuis Okta / Entra ID Provisioning Agent réel |
| **SCIM 2.0 Connector (Outbound)** | **OUI** (`IamProvisioningAndPhysicalService.cs`) | **OUI** (test HTTP réel + `RetryJobAsync` + backoff) | **NON** | Endpoint SCIM cible, secret chiffré via `ISecretProtector`, politique retry | Test de push création/modification/suspension vers un serveur SCIM tiers |
| **OIDC IdP (Authorization Code + PKCE)** | **OUI** (`OpenIddict 7.10.1`) | **OUI** (Discovery, JWKS, Auth Code + PKCE `S256`, Token, UserInfo, EndSession) | **NON** (testé via client HTTP de test) | Certificats `.pfx` signing/encryption persistants, `RedirectUri` exactes | Test SSO avec une application client externe réelle (ex. Grafana, GitLab, app métier) |
| **Active Directory (AD)** | **Abstraction / Détection** | **NON** (`ExternalDependencyRequired`) | **NON** | Contrôleur de domaine AD joignable (LDAPS `:636`), compte de service lecture/écriture, CA interne | Bind LDAPS, recherche OU/groupes, mapping `objectGUID`/`sAMAccountName`, désactivation |
| **LDAP (OpenLDAP / FreeIPA)** | **Abstraction / Détection** | **NON** (`ExternalDependencyRequired`) | **NON** | Serveur LDAP/LDAPS, Base DN, filtre utilisateurs, certificat TLS | Bind LDAP, pagination `PagedResults`, synchronisation delta et groupes |
| **Microsoft Entra ID** | **Abstraction / Détection** | **NON** (`ExternalDependencyRequired`) | **NON** | Tenant Entra ID, App Registration, permissions Microsoft Graph (`User.ReadWrite.All`, `Group.ReadWrite.All`), secret/certificat | Auth OAuth2 client credentials vers Graph API, delta query, provisioning |
| **SAML 2.0 (SP / IdP)** | **Non implémenté** (extension prévue) | **NON** | **NON** | Bibliothèque SAML 2.0 certifiée, métadonnées XML IdP/SP, certificats X.509 | Échange `AuthnRequest` / `SAMLResponse`, validation signature XML, SLO |
| **Passerelle SMTP (Notifications)** | **Contrat applicatif** | **NON** (log/notification interne) | **NON** | Serveur SMTP (`Host`, `Port`, `TLS`, credentials), domaine SPF/DKIM/DMARC | Envoi réel d'invitations visiteurs, alertes MFA/IGA et campagnes de certification |
| **Passerelle SMS** | **Contrat applicatif** | **NON** | **NON** | Fournisseur SMS (Twilio / OVH / Azure Communication Services), API key | Envoi réel de notifications/codes d'accueil visiteurs |
| **Contrôleurs physiques (OSDP / Wiegand / PACS)** | **Modèle & API complets** (`AccessPoints`, `PhysicalAccessGrants`, `PhysicalAccessEvents`, `Badges`) | **OUI** (API, plages horaires UTC, révocation, statut Badge/Identity) | **NON** (aucun contrôleur physique raccordé) | Passerelle hardware/middleware PACS (HID, Gallagher, Genetec, LenelS2), réseau OT isolé | Réception temps réel des événements lecteur, synchronisation des listes d'accès/révocation sur contrôleur réel |

---

## 2. ENGAGEMENT DE NON-SURENCHÈRE

- Les connecteurs `Active Directory`, `LDAP`, `Microsoft Entra ID` et `SAML` ne sont **pas** simulés comme connectés : ils retournent explicitement `ExternalDependencyRequired` tant qu'un environnement externe réel n'est pas configuré et testé.
- La gestion d'accès physique est **entièrement opérationnelle au niveau logiciel et API** (zones/points d'accès, plages horaires, révocation immédiate, couplage `Identity`/`Badge`/`Visitor`), mais **le pilotage matériel de portes physiques** reste dépendant de l'intégration d'un contrôleur PACS cible.
