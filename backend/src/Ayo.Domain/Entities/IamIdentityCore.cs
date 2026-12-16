using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class Person : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string PrimaryEmail { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string PersonType { get; set; } = "Internal"; // Internal | External | Contractor | Partner | Guest
    public string Status { get; set; } = "Active"; // Active | Suspended | Archived
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }
}

public class Identity : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? PersonId { get; set; } // Null for non-human / service identities
    public string IdentityType { get; set; } = "Human"; // Human | Service | External | Temporary
    public string Identifier { get; set; } = string.Empty; // Unique per org (email or service URN)
    public string? ExternalId { get; set; } // SCIM 2.0 externalId
    public string DisplayName { get; set; } = string.Empty;
    public string Status { get; set; } = "Active"; // Active | Suspended | Revoked | Archived
    public string RiskLevel { get; set; } = "Low"; // Low | Medium | High | Critical
    public string Source { get; set; } = "Local"; // Local | HR | SCIM | OIDC | Visitor
    public string? OrganizationUnitId { get; set; }
    public string? ManagerIdentityId { get; set; }
    public DateTimeOffset? ValidFrom { get; set; }
    public DateTimeOffset? ValidUntil { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }

    public ICollection<IdentityAttribute> Attributes { get; set; } = new List<IdentityAttribute>();
}

public class IdentityAttribute : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string Key { get; set; } = string.Empty;
    public string Value { get; set; } = string.Empty;
    public bool IsSensitive { get; set; }
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class IdentityHistoryEntry : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string Action { get; set; } = string.Empty; // Created | Updated | Suspended | Reactivated | Merged | Archived
    public string ActorId { get; set; } = string.Empty;
    public string ActorName { get; set; } = string.Empty;
    public string Details { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class OrganizationUnit : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? ParentUnitId { get; set; }
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string UnitType { get; set; } = "Department"; // Organization | LegalEntity | BusinessUnit | Department | Team | Site
    public string? ManagerIdentityId { get; set; }
    public string? SiteId { get; set; }
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class Account : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? IdentityId { get; set; } // Null if orphaned
    public string? LegacyUserId { get; set; } // Link to existing User entity
    public string Username { get; set; } = string.Empty;
    public string AccountType { get; set; } = "Workforce"; // Workforce | Privileged | Service | External | Temporary
    public string Status { get; set; } = "Active"; // Active | Suspended | Locked | Disabled | Orphaned
    public bool IsPrivileged { get; set; }
    public bool IsOrphaned { get; set; }
    public DateTimeOffset? LastLoginAt { get; set; }
    public DateTimeOffset? ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }
}

public class AccountAssignment : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string AccountId { get; set; } = string.Empty;
    public string? OrganizationUnitId { get; set; }
    public string? SiteId { get; set; }
    public string Title { get; set; } = string.Empty;
    public string AssignmentType { get; set; } = "Primary"; // Primary | Secondary | Temporary
    public string Status { get; set; } = "Active"; // Active | Revoked | Expired
    public DateTimeOffset ValidFrom { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ValidUntil { get; set; }
}
