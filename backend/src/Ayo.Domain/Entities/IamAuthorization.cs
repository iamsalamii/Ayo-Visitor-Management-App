using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class IamGroup : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string? ExternalId { get; set; }
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<IamGroupMember> Members { get; set; } = new List<IamGroupMember>();
    public ICollection<IamGroupRole> GroupRoles { get; set; } = new List<IamGroupRole>();
}

public class IamGroupMember : ITenantScoped
{
    public string GroupId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public DateTimeOffset AddedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class IamGroupRole : ITenantScoped
{
    public string GroupId { get; set; } = string.Empty;
    public string RoleId { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
}

public class IamUserRole : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string RoleId { get; set; } = string.Empty;
    public DateTimeOffset AssignedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ExpiresAt { get; set; }
}

public class ResourceDefinition : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ResourceType { get; set; } = "Application"; // Application | Module | PhysicalZone | Data
    public string Criticality { get; set; } = "Medium"; // Low | Medium | High | Critical
}

public class ActionDefinition : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
}

public class AccessPolicy : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Effect { get; set; } = "Allow"; // Allow | Deny
    public int Priority { get; set; } = 100;
    public string ResourceCode { get; set; } = "*";
    public string ActionCode { get; set; } = "*";
    public string? RequiredRoleId { get; set; }
    public string? RequiredGroupCode { get; set; }
    public string? AllowedSiteId { get; set; }
    public string? MaxRiskLevel { get; set; } // Low | Medium | High | Critical
    public bool RequireBusinessHours { get; set; }
    public string? RequiredAttributeKey { get; set; }
    public string? RequiredAttributeValue { get; set; }
    public bool RequireManagerOfTarget { get; set; }
    public int Version { get; set; } = 1;
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class PolicyDecisionLog : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? SubjectUserId { get; set; }
    public string? IdentityId { get; set; }
    public string ResourceCode { get; set; } = string.Empty;
    public string ActionCode { get; set; } = string.Empty;
    public string Decision { get; set; } = "Deny"; // Allow | Deny
    public string Reason { get; set; } = string.Empty;
    public string? MatchedPolicyId { get; set; }
    public string? SiteId { get; set; }
    public DateTimeOffset EvaluatedAt { get; set; } = DateTimeOffset.UtcNow;
}
