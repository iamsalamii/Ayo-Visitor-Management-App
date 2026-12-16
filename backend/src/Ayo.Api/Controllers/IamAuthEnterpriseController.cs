using System.Security.Cryptography;
using Ayo.Api.Security;
using Ayo.Application.Abstractions;
using Ayo.Application.Auth;
using Ayo.Application.Iam;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Ayo.Api.Controllers;

public sealed record CreateOidcClientRequest(
    string ClientId,
    string DisplayName,
    string? ClientSecret,
    string[]? Scopes,
    string[]? RedirectUris = null,
    string[]? PostLogoutRedirectUris = null,
    string? ClientType = null,
    string[]? GrantTypes = null,
    bool RequirePkce = true);

public sealed record UpdateOrgSecurityPolicyRequest(
    bool RequireMfaForAdmins,
    bool RequireMfaForAllUsers,
    bool AllowTotp,
    bool AllowPasskeys,
    int SessionTimeoutMinutes,
    int RefreshTokenDays,
    string AllowedDomainsCsv,
    int AuditRetentionDays);

[ApiController]
[Route("api/v1/iam/auth")]
public sealed class IamAuthEnterpriseController : ControllerBase
{
    private readonly IamAuthEnterpriseService _service;
    private readonly WebAuthnService _webAuthn;
    private readonly IOpenIddictApplicationManager _oidcApps;
    private readonly ITenantContext _tenant;
    private readonly IAppDbContext _db;
    private readonly IHostEnvironment _env;

    public IamAuthEnterpriseController(
        IamAuthEnterpriseService service,
        WebAuthnService webAuthn,
        IOpenIddictApplicationManager oidcApps,
        ITenantContext tenant,
        IAppDbContext db,
        IHostEnvironment env)
    {
        _service = service;
        _webAuthn = webAuthn;
        _oidcApps = oidcApps;
        _tenant = tenant;
        _db = db;
        _env = env;
    }

    [HttpGet("sessions")]
    [RequirePermission()]
    public async Task<ActionResult<IReadOnlyList<AuthSession>>> ListSessions([FromQuery] string? userId, CancellationToken ct)
        => Ok(await _service.ListSessionsAsync(userId, ct));

    [HttpPost("sessions/{id}/revoke")]
    [RequirePermission()]
    public async Task<IActionResult> RevokeSession(string id, CancellationToken ct)
    {
        await _service.RevokeSessionAsync(id, ct);
        return NoContent();
    }

    [HttpGet("mfa")]
    [RequirePermission()]
    public async Task<ActionResult<IReadOnlyList<object>>> ListMyMfa(CancellationToken ct)
        => Ok(await _service.ListMyMfaAsync(ct));

    [HttpPost("mfa/totp/enroll")]
    [RequirePermission()]
    public async Task<ActionResult<TotpEnrollResponse>> EnrollTotp([FromQuery] string? label, CancellationToken ct)
        => Ok(await _service.EnrollTotpAsync(label, ct));

    [HttpPost("mfa/totp/verify")]
    [RequirePermission()]
    public async Task<ActionResult<TotpVerifyResponse>> VerifyTotp([FromBody] VerifyTotpRequest req, CancellationToken ct)
        => Ok(await _service.VerifyAndEnableTotpAsync(req, ct));

    [HttpDelete("mfa/{id}")]
    [RequirePermission()]
    public async Task<IActionResult> DisableMfa(string id, CancellationToken ct)
    {
        await _service.DisableMfaAsync(id, ct);
        return NoContent();
    }

    [HttpPost("passkeys/challenge")]
    [RequirePermission()]
    public async Task<IActionResult> GetPasskeyChallenge(CancellationToken ct)
    {
        var (challengeId, options) = await _webAuthn.BeginRegisterAsync(ct);
        return Ok(new { challengeId, options });
    }

    [HttpPost("passkeys/register/options")]
    [RequirePermission()]
    public async Task<IActionResult> BeginPasskeyRegister(CancellationToken ct)
    {
        var (challengeId, options) = await _webAuthn.BeginRegisterAsync(ct);
        return Ok(new { challengeId, options });
    }

    [HttpPost("passkeys/register/complete")]
    [RequirePermission()]
    public async Task<IActionResult> CompletePasskeyRegister([FromBody] WebAuthnRegisterCompleteRequest req, CancellationToken ct)
        => Ok(await _webAuthn.CompleteRegisterAsync(req, ct));

    [HttpPost("passkeys/login/options")]
    [AllowAnonymous]
    public async Task<IActionResult> BeginPasskeyLogin([FromBody] WebAuthnLoginOptionsRequest req, CancellationToken ct)
    {
        var (challengeId, options) = await _webAuthn.BeginLoginAsync(req.Email, ct);
        return Ok(new { challengeId, options });
    }

    [HttpPost("passkeys/login/complete")]
    [AllowAnonymous]
    public async Task<ActionResult<AuthSessionDto>> CompletePasskeyLogin([FromBody] WebAuthnLoginCompleteRequest req, CancellationToken ct)
    {
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var (session, refresh) = await _webAuthn.CompleteLoginAsync(req, ip, ct);
        Response.Cookies.Append("ayo_refresh_token", refresh, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = !_env.IsDevelopment(),
            Expires = DateTimeOffset.UtcNow.AddDays(7),
            Path = "/api/v1/auth"
        });
        return Ok(session);
    }

    [HttpGet("security-policy")]
    [RequirePermission(PermissionKeys.IamAuthManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<OrgSecurityPolicy>> GetSecurityPolicy(CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var policy = await _db.OrgSecurityPolicies.AsNoTracking().FirstOrDefaultAsync(p => p.OrganizationId == orgId, ct)
            ?? new OrgSecurityPolicy { OrganizationId = orgId };
        return Ok(policy);
    }

    [HttpPut("security-policy")]
    [RequirePermission(PermissionKeys.IamAuthManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<OrgSecurityPolicy>> UpdateSecurityPolicy([FromBody] UpdateOrgSecurityPolicyRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var policy = await _db.OrgSecurityPolicies.FirstOrDefaultAsync(p => p.OrganizationId == orgId, ct);
        if (policy is null)
        {
            policy = new OrgSecurityPolicy { OrganizationId = orgId };
            _db.OrgSecurityPolicies.Add(policy);
        }
        policy.RequireMfaForAdmins = req.RequireMfaForAdmins;
        policy.RequireMfaForAllUsers = req.RequireMfaForAllUsers;
        policy.AllowTotp = req.AllowTotp;
        policy.AllowPasskeys = req.AllowPasskeys;
        policy.SessionTimeoutMinutes = Math.Clamp(req.SessionTimeoutMinutes, 5, 480);
        policy.RefreshTokenDays = Math.Clamp(req.RefreshTokenDays, 1, 90);
        policy.AllowedDomainsCsv = req.AllowedDomainsCsv?.Trim() ?? string.Empty;
        policy.AuditRetentionDays = Math.Clamp(req.AuditRetentionDays, 30, 3650);
        policy.UpdatedAt = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync(ct);
        return Ok(policy);
    }

    // --- OIDC / OAuth 2.0 Client Management (OpenIddict) ---
    [HttpGet("oidc-clients")]
    [RequirePermission(PermissionKeys.IamAuthManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<IReadOnlyList<object>>> ListOidcClients(CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? string.Empty;
        var list = new List<object>();
        await foreach (var app in _oidcApps.ListAsync(count: 100, offset: 0, cancellationToken: ct))
        {
            var clientId = await _oidcApps.GetClientIdAsync(app, ct) ?? string.Empty;
            if (!clientId.StartsWith($"{orgId}:", StringComparison.Ordinal)) continue;
            var displayName = await _oidcApps.GetDisplayNameAsync(app, ct);
            var perms = await _oidcApps.GetPermissionsAsync(app, ct);
            list.Add(new { clientId, displayName, permissions = perms });
        }
        return Ok(list);
    }

    [HttpPost("oidc-clients")]
    [RequirePermission(PermissionKeys.IamAuthManage, PermissionKeys.SettingsManage)]
    public async Task<IActionResult> CreateOidcClient([FromBody] CreateOidcClientRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var scopedClientId = $"{orgId}:{req.ClientId.Trim()}";
        if (await _oidcApps.FindByClientIdAsync(scopedClientId, ct) is not null)
            throw new ConflictException("Ce Client ID OIDC existe déjà.");

        var isPublic = string.Equals(req.ClientType, ClientTypes.Public, StringComparison.OrdinalIgnoreCase);
        var descriptor = new OpenIddictApplicationDescriptor
        {
            ClientId = scopedClientId,
            ClientType = isPublic ? ClientTypes.Public : ClientTypes.Confidential,
            ClientSecret = isPublic ? null : (string.IsNullOrWhiteSpace(req.ClientSecret) ? Guid.NewGuid().ToString("N") : req.ClientSecret),
            DisplayName = req.DisplayName.Trim(),
            Permissions =
            {
                Permissions.Endpoints.Token,
                Permissions.Endpoints.Authorization,
                Permissions.Endpoints.EndSession,
                Permissions.Endpoints.Introspection,
                Permissions.Endpoints.Revocation,
                Permissions.ResponseTypes.Code,
                Permissions.Prefixes.Scope + "openid",
                Permissions.Prefixes.Scope + "profile",
                Permissions.Prefixes.Scope + "email",
                Permissions.Prefixes.Scope + "roles",
                Permissions.Prefixes.Scope + "ayo.api"
            }
        };

        var grantTypes = req.GrantTypes is { Length: > 0 } ? req.GrantTypes : new[] { "client_credentials", "authorization_code", "refresh_token" };
        foreach (var gt in grantTypes)
        {
            if (gt == "client_credentials" && !isPublic) descriptor.Permissions.Add(Permissions.GrantTypes.ClientCredentials);
            if (gt == "authorization_code") descriptor.Permissions.Add(Permissions.GrantTypes.AuthorizationCode);
            if (gt == "refresh_token") descriptor.Permissions.Add(Permissions.GrantTypes.RefreshToken);
        }

        if (req.RequirePkce)
            descriptor.Requirements.Add(Requirements.Features.ProofKeyForCodeExchange);

        if (req.RedirectUris is not null)
        {
            foreach (var uri in req.RedirectUris.Where(u => Uri.TryCreate(u, UriKind.Absolute, out _)))
                descriptor.RedirectUris.Add(new Uri(uri));
        }
        if (req.PostLogoutRedirectUris is not null)
        {
            foreach (var uri in req.PostLogoutRedirectUris.Where(u => Uri.TryCreate(u, UriKind.Absolute, out _)))
                descriptor.PostLogoutRedirectUris.Add(new Uri(uri));
        }

        if (req.Scopes is not null)
        {
            foreach (var s in req.Scopes.Where(x => !string.IsNullOrWhiteSpace(x)))
                descriptor.Permissions.Add(Permissions.Prefixes.Scope + s.Trim());
        }

        await _oidcApps.CreateAsync(descriptor, ct);
        return Ok(new { clientId = scopedClientId, displayName = descriptor.DisplayName, clientType = descriptor.ClientType });
    }
}
