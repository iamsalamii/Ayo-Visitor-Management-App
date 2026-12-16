# AYO UNIFIED IAM — PROTOCOLES (OIDC, WEBAUTHN FIDO2, SCIM 2.0 & CONNECTEURS)

## 1. OpenID Connect / OAuth 2.0 (`OpenIddict 7.10.1`)
- **Discovery & JWKS :** `GET /.well-known/openid-configuration`, `GET /.well-known/jwks`.
- **Authorization Code + PKCE (`S256`) :** `GET/POST /connect/authorize` (valide `client_id`, `redirect_uri`, `scope`, `state`, `nonce`, `code_challenge`, session `sid` active).
- **Token Endpoint :** `POST /connect/token` (`authorization_code`, `refresh_token`, `client_credentials` avec validation stricte des scopes `SEC-06`).
- **UserInfo & EndSession :** `GET/POST /connect/userinfo`, `GET/POST /connect/endsession`.
- **Clés de signature/chiffrement :** Certificats X.509 `.pfx` persistants obligatoires hors `Development`/`Testing` (`OpenIddict:SigningCertPath`, `OpenIddict:EncryptionCertPath`).

## 2. WebAuthn / FIDO2 (`Fido2.AspNet 4.3.3`)
- **Enregistrement :** `POST /api/v1/iam/auth/passkeys/register/options` → `navigator.credentials.create()` → `POST /api/v1/iam/auth/passkeys/register/complete`.
- **Authentification :** `POST /api/v1/iam/auth/passkeys/login/options` → `navigator.credentials.get()` → `POST /api/v1/iam/auth/passkeys/login/complete` (vérification signature COSE, origine, RP ID, anti-rejeu `SignCount`).

## 3. SCIM 2.0 (RFC 7643 / 7644)
- **Découverte :** `/scim/v2/ServiceProviderConfig`, `/scim/v2/Schemas`, `/scim/v2/ResourceTypes`.
- **Utilisateurs & Groupes :** `/scim/v2/Users` et `/scim/v2/Groups` (`GET`, `GET /{id}`, `POST`, `PUT`, `PATCH`, `DELETE`), `filter` (`eq`, `sw`, `co`), pagination (`startIndex`, `count`), tri (`sortBy`, `sortOrder`), `ETag`/`If-Match` (`412 Precondition Failed`).
- **Authentification :** Bearer `ScimToken` SHA-256 par tenant (séparé de l'auth JWT utilisateur).

## 4. Connecteurs & Provisioning
- **Connecteur `SCIM2` :** Test HTTP réel (`/ServiceProviderConfig`) et jobs avec retry/backoff exponentiel (`RetryJobAsync`).
- **Connecteurs dépendants d'infra externe :** `LDAP`, `ActiveDirectory`, `EntraID`, `SAML` signalent `ExternalDependencyRequired` tant qu'un annuaire/tenant externe n'est pas configuré.
