using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class Role : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string DescriptionEn { get; set; } = string.Empty;
    public bool IsSystem { get; set; }
    public ICollection<RolePermission> RolePermissions { get; set; } = new List<RolePermission>();
}

public class RolePermission
{
    public string RoleId { get; set; } = string.Empty;
    public string PermissionKey { get; set; } = string.Empty;
    public Role Role { get; set; } = null!;
}

public class User : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string RoleId { get; set; } = string.Empty;
    public bool AllSitesAccess { get; set; }
    public string DepartmentId { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public string AvatarInitials { get; set; } = string.Empty;
    public string Title { get; set; } = string.Empty;
    public int FailedLoginAttempts { get; set; }
    public DateTimeOffset? LockoutUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? IdentityId { get; set; }
    public string? AccountId { get; set; }

    public ICollection<UserAllowedSite> AllowedSites { get; set; } = new List<UserAllowedSite>();
}

public class UserAllowedSite
{
    public string UserId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public User User { get; set; } = null!;
}

public class RefreshToken : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string? SessionId { get; set; }
    public string OrganizationId { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
    public string? ReplacedByTokenId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public string? CreatedByIp { get; set; }

    public bool IsActive(DateTimeOffset now) => RevokedAt is null && ExpiresAt > now;
}
