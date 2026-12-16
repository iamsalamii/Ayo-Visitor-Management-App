using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class VisitorType : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string LabelFr { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;
    public string Color { get; set; } = "indigo";
    public bool RequiresApprovalByDefault { get; set; }
    public bool RequiresEscort { get; set; }
    public string BadgeTemplateId { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
}

public class VisitPurpose : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string LabelFr { get; set; } = string.Empty;
    public string LabelEn { get; set; } = string.Empty;
    public int DefaultDurationMinutes { get; set; } = 60;
    public bool RequiresComplianceSignature { get; set; }
    public bool Active { get; set; } = true;
}

public class WorkflowConfig : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = "default";
    public bool RequireApprovalForWalkIn { get; set; }
    public bool RequireHostApproval { get; set; }
    public bool RequireManagerApprovalForRestrictedZones { get; set; } = true;
    public bool AllowSpontaneousCheckIn { get; set; } = true;
    public int InvitationValidityDays { get; set; } = 7;
    public int MaxVisitDurationMinutes { get; set; } = 480;
    public bool RequireBadgeForCheckIn { get; set; } = true;
    public bool RequireComplianceSignature { get; set; } = true;
    public List<string> AllowedDefaultZoneIds { get; set; } = new();
}
