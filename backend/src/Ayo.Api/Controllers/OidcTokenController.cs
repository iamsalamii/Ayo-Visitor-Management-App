using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Ayo.Application.Abstractions;
using Microsoft.AspNetCore;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using OpenIddict.Abstractions;
using OpenIddict.Server.AspNetCore;
using static OpenIddict.Abstractions.OpenIddictConstants;

namespace Ayo.Api.Controllers;

[ApiController]
public sealed class OidcTokenController : ControllerBase
{
    private readonly IOpenIddictApplicationManager _applicationManager;
    private readonly IAppDbContext _db;

    public OidcTokenController(IOpenIddictApplicationManager applicationManager, IAppDbContext db)
    {
        _applicationManager = applicationManager;
        _db = db;
    }

    [HttpGet("~/connect/authorize")]
    [HttpPost("~/connect/authorize")]
    public async Task<IActionResult> Authorize(CancellationToken ct)
    {
        var request = HttpContext.GetOpenIddictServerRequest()
            ?? throw new InvalidOperationException("Requête OpenIddict introuvable.");

        var authResult = await HttpContext.AuthenticateAsync(JwtBearerDefaults.AuthenticationScheme);
        if (!authResult.Succeeded || authResult.Principal is null)
        {
            var returnUrl = $"{Request.Path}{Request.QueryString}";
            if (Request.Headers.Accept.Any(a => a?.Contains("text/html", StringComparison.OrdinalIgnoreCase) == true))
                return Redirect($"/login?oidcReturnUrl={Uri.EscapeDataString(returnUrl)}");

            return Unauthorized(new { error = Errors.LoginRequired, error_description = "Authentification utilisateur requise pour le flux OIDC." });
        }

        var userId = authResult.Principal.FindFirst(JwtRegisteredClaimNames.Sub)?.Value
            ?? authResult.Principal.FindFirst(ClaimTypes.NameIdentifier)?.Value;
        var orgId = authResult.Principal.FindFirst("org_id")?.Value;
        var sid = authResult.Principal.FindFirst("sid")?.Value;

        if (string.IsNullOrWhiteSpace(userId) || string.IsNullOrWhiteSpace(orgId) || string.IsNullOrWhiteSpace(sid))
            return Forbid(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);

        var sessionOk = await _db.AuthSessions.IgnoreQueryFilters().AsNoTracking()
            .AnyAsync(s => s.Id == sid && s.OrganizationId == orgId && s.UserId == userId && s.RevokedAt == null && s.ExpiresAt > DateTimeOffset.UtcNow, ct);
        if (!sessionOk)
            return Unauthorized(new { error = Errors.LoginRequired, error_description = "Session utilisateur expirée ou révoquée." });

        var user = await _db.Users.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId && u.Active, ct);
        if (user is null)
            return Forbid(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);

        var application = await _applicationManager.FindByClientIdAsync(request.ClientId!, ct)
            ?? throw new InvalidOperationException("Client OIDC introuvable.");

        var clientPerms = await _applicationManager.GetPermissionsAsync(application, ct);
        var allowedScopes = clientPerms
            .Where(p => p.StartsWith(Permissions.Prefixes.Scope, StringComparison.Ordinal))
            .Select(p => p[Permissions.Prefixes.Scope.Length..])
            .ToHashSet(StringComparer.Ordinal);

        var requestedScopes = request.GetScopes();
        if (requestedScopes.Any(s => !allowedScopes.Contains(s)))
        {
            return Forbid(
                authenticationSchemes: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                properties: new AuthenticationProperties(new Dictionary<string, string?>
                {
                    [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidScope,
                    [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Scope non autorisé pour ce client OIDC."
                }));
        }

        var identity = new ClaimsIdentity(
            authenticationType: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
            nameType: Claims.Name,
            roleType: Claims.Role);

        identity.SetClaim(Claims.Subject, user.Id)
            .SetClaim(Claims.Email, user.Email)
            .SetClaim(Claims.Name, $"{user.FirstName} {user.LastName}".Trim())
            .SetClaim(Claims.Role, user.RoleId)
            .SetClaim("org_id", user.OrganizationId)
            .SetClaim("sid", sid);

        identity.SetScopes(requestedScopes);
        identity.SetDestinations(claim => claim.Type switch
        {
            Claims.Name or Claims.Email or Claims.Role or "org_id" => new[] { Destinations.AccessToken, Destinations.IdentityToken },
            _ => new[] { Destinations.AccessToken }
        });

        return SignIn(new ClaimsPrincipal(identity), OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
    }

    [HttpPost("~/connect/token")]
    [Produces("application/json")]
    public async Task<IActionResult> Exchange(CancellationToken ct)
    {
        var request = HttpContext.GetOpenIddictServerRequest()
            ?? throw new InvalidOperationException("Requête OpenIddict introuvable.");

        if (request.IsClientCredentialsGrantType())
        {
            var application = await _applicationManager.FindByClientIdAsync(request.ClientId!, ct)
                ?? throw new InvalidOperationException("Client OIDC/OAuth2 introuvable.");

            var clientPerms = await _applicationManager.GetPermissionsAsync(application, ct);
            var allowedScopes = clientPerms
                .Where(p => p.StartsWith(Permissions.Prefixes.Scope, StringComparison.Ordinal))
                .Select(p => p[Permissions.Prefixes.Scope.Length..])
                .ToHashSet(StringComparer.Ordinal);

            var requestedScopes = request.GetScopes();
            if (requestedScopes.Any(s => !allowedScopes.Contains(s)))
            {
                return Forbid(
                    authenticationSchemes: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                    properties: new AuthenticationProperties(new Dictionary<string, string?>
                    {
                        [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidScope,
                        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Un ou plusieurs scopes demandés ne sont pas autorisés pour ce client."
                    }));
            }

            var identity = new ClaimsIdentity(
                authenticationType: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                nameType: Claims.Name,
                roleType: Claims.Role);

            identity.SetClaim(Claims.Subject, await _applicationManager.GetClientIdAsync(application, ct));
            identity.SetClaim(Claims.Name, await _applicationManager.GetDisplayNameAsync(application, ct));
            identity.SetScopes(requestedScopes);
            identity.SetDestinations(_ => [Destinations.AccessToken]);

            return SignIn(new ClaimsPrincipal(identity), OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        }

        if (request.IsAuthorizationCodeGrantType() || request.IsRefreshTokenGrantType())
        {
            var result = await HttpContext.AuthenticateAsync(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
            if (!result.Succeeded || result.Principal is null)
            {
                return Forbid(
                    authenticationSchemes: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                    properties: new AuthenticationProperties(new Dictionary<string, string?>
                    {
                        [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidGrant,
                        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Jeton ou code d'autorisation invalide."
                    }));
            }

            var userId = result.Principal.GetClaim(Claims.Subject);
            var orgId = result.Principal.GetClaim("org_id");
            var user = await _db.Users.IgnoreQueryFilters().AsNoTracking()
                .FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId && u.Active, ct);
            if (user is null)
            {
                return Forbid(
                    authenticationSchemes: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                    properties: new AuthenticationProperties(new Dictionary<string, string?>
                    {
                        [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidGrant,
                        [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Utilisateur désactivé ou introuvable."
                    }));
            }

            if (!string.IsNullOrWhiteSpace(user.IdentityId))
            {
                var idActive = await _db.Identities.IgnoreQueryFilters().AsNoTracking()
                    .AnyAsync(i => i.Id == user.IdentityId && i.OrganizationId == user.OrganizationId && i.Status == "Active", ct);
                if (!idActive)
                {
                    return Forbid(
                        authenticationSchemes: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                        properties: new AuthenticationProperties(new Dictionary<string, string?>
                        {
                            [OpenIddictServerAspNetCoreConstants.Properties.Error] = Errors.InvalidGrant,
                            [OpenIddictServerAspNetCoreConstants.Properties.ErrorDescription] = "Identité suspendue ou révoquée."
                        }));
                }
            }

            var identity = new ClaimsIdentity(result.Principal.Claims,
                authenticationType: OpenIddictServerAspNetCoreDefaults.AuthenticationScheme,
                nameType: Claims.Name,
                roleType: Claims.Role);
            identity.SetDestinations(claim => claim.Type switch
            {
                Claims.Name or Claims.Email or Claims.Role or "org_id" => new[] { Destinations.AccessToken, Destinations.IdentityToken },
                _ => new[] { Destinations.AccessToken }
            });

            return SignIn(new ClaimsPrincipal(identity), OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
        }

        return BadRequest(new { error = Errors.UnsupportedGrantType });
    }

    [Authorize(AuthenticationSchemes = OpenIddictServerAspNetCoreDefaults.AuthenticationScheme)]
    [HttpGet("~/connect/userinfo")]
    [HttpPost("~/connect/userinfo")]
    [Produces("application/json")]
    public async Task<IActionResult> Userinfo(CancellationToken ct)
    {
        var userId = User.GetClaim(Claims.Subject);
        var orgId = User.GetClaim("org_id");
        var user = await _db.Users.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId && u.Active, ct);
        if (user is null)
            return Challenge(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);

        return Ok(new
        {
            sub = user.Id,
            email = user.Email,
            name = $"{user.FirstName} {user.LastName}".Trim(),
            given_name = user.FirstName,
            family_name = user.LastName,
            role = user.RoleId,
            org_id = user.OrganizationId
        });
    }

    [HttpGet("~/connect/endsession")]
    [HttpPost("~/connect/endsession")]
    public IActionResult EndSession()
        => SignOut(OpenIddictServerAspNetCoreDefaults.AuthenticationScheme);
}
