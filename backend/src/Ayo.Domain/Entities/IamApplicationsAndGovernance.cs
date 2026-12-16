using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class ConnectedApplication : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string AppType { get; set; } = "Internal"; // Internal | OIDC | SAML | SaaS
    public string Criticality { get; set; } = "Medium"; // Low | Medium | High | Critical
    public string? OwnerIdentityId { get; set; }
    public string ResourceCode { get; set; } = string.Empty;
    public string Status { get; set; } = "Active"; // Active | Disabled
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<ApplicationEntitlement> Entitlements { get; set; } = new List<ApplicationEntitlement>();
}

public class ApplicationEntitlement : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string ApplicationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public bool IsPrivileged { get; set; }
    public bool RequiresApproval { get; set; } = true;
}

public class IdentityEntitlement : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string ApplicationId { get; set; } = string.Empty;
    public string EntitlementId { get; set; } = string.Empty;
    public string GrantedBy { get; set; } = string.Empty;
    public DateTimeOffset GrantedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ExpiresAt { get; set; }
    public string Status { get; set; } = "Active"; // Active | Revoked | Expired
}

public class SoDConstraint : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string EntitlementAId { get; set; } = string.Empty;
    public string EntitlementBId { get; set; } = string.Empty;
    public string Severity { get; set; } = "Blocking"; // Blocking | Warning
    public string RuleType { get; set; } = "Entitlement"; // Entitlement | Role
    public string? RoleAId { get; set; }
    public string? RoleBId { get; set; }
    public bool AllowException { get; set; }
    public bool Active { get; set; } = true;
}

public class ApprovalDelegation : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string DelegatorUserId { get; set; } = string.Empty;
    public string DelegateUserId { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public DateTimeOffset StartsAt { get; set; }
    public DateTimeOffset EndsAt { get; set; }
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class AccessRequest : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string RequesterIdentityId { get; set; } = string.Empty;
    public string TargetIdentityId { get; set; } = string.Empty;
    public string ApplicationId { get; set; } = string.Empty;
    public string EntitlementId { get; set; } = string.Empty;
    public string Justification { get; set; } = string.Empty;
    public string RequestType { get; set; } = "ApplicationEntitlement"; // ApplicationEntitlement | Role | Permission | TemporaryAccess
    public string? RequestedRoleId { get; set; }
    public string? RequestedPermissionKey { get; set; }
    public bool IsTemporary { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Approved | Rejected | Cancelled
    public int CurrentStep { get; set; } = 1;
    public int TotalSteps { get; set; } = 1;
    public DateTimeOffset? ExpiresAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? DecidedAt { get; set; }
    public uint RowVersion { get; set; }

    public ICollection<AccessApprovalStep> Steps { get; set; } = new List<AccessApprovalStep>();
}

public class AccessApprovalStep : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string AccessRequestId { get; set; } = string.Empty;
    public int StepOrder { get; set; }
    public string ApproverRoleId { get; set; } = string.Empty;
    public string? ApproverUserId { get; set; }
    public string Decision { get; set; } = "Pending"; // Pending | Approved | Rejected
    public string? Comment { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
}

public class CertificationCampaign : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Status { get; set; } = "Active"; // Active | Completed
    public DateTimeOffset DueDate { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<AccessReviewItem> Items { get; set; } = new List<AccessReviewItem>();
}

public class AccessReviewItem : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string CampaignId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string EntitlementId { get; set; } = string.Empty;
    public string Decision { get; set; } = "Pending"; // Pending | Certified | Revoked
    public string? ReviewerUserId { get; set; }
    public DateTimeOffset? ReviewedAt { get; set; }
}
