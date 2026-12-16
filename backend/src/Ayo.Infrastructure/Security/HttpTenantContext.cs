using System.Security.Claims;
using Ayo.Domain.Common;
using Microsoft.AspNetCore.Http;

namespace Ayo.Infrastructure.Security;

public sealed class HttpTenantContext : ITenantContext
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public HttpTenantContext(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    private ClaimsPrincipal? Principal => _httpContextAccessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public string? OrganizationId =>
        Principal?.FindFirst("org_id")?.Value
        ?? _httpContextAccessor.HttpContext?.Items["PublicOrganizationId"] as string;

    public string? UserId => Principal?.FindFirst(ClaimTypes.NameIdentifier)?.Value
        ?? Principal?.FindFirst("sub")?.Value;

    public string? SessionId => Principal?.FindFirst("sid")?.Value;

    public string? ActorName => Principal?.FindFirst("actor_name")?.Value;
    public string? ActorRole => Principal?.FindFirst("role_id")?.Value;
    public bool AllSitesAccess => string.Equals(Principal?.FindFirst("all_sites")?.Value, "true", StringComparison.OrdinalIgnoreCase);

    public IReadOnlyCollection<string> AllowedSiteIds =>
        Principal?.FindAll("site").Select(c => c.Value).ToArray() ?? Array.Empty<string>();

    public IReadOnlyCollection<string> Permissions =>
        Principal?.FindAll("perm").Select(c => c.Value).ToArray() ?? Array.Empty<string>();

    public bool HasSiteAccess(string siteId) =>
        AllSitesAccess || AllowedSiteIds.Contains(siteId, StringComparer.Ordinal);

    public bool HasPermission(string permission) =>
        Permissions.Contains(permission, StringComparer.Ordinal);
}

public sealed class SystemClock : IClock
{
    public DateTimeOffset UtcNow => DateTimeOffset.UtcNow;
}
