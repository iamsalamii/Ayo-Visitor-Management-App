using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class Visitor : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string PhoneCountryCode { get; set; } = "+33";
    public string Phone { get; set; } = string.Empty;
    public string OrganizationName { get; set; } = string.Empty;
    public string JobTitle { get; set; } = string.Empty;
    public string VisitorTypeId { get; set; } = string.Empty;
    public string? DocumentType { get; set; }
    public string? DocumentRef { get; set; }
    public string Status { get; set; } = "Active"; // Active | Archived | Restricted
    public string PreferredLanguage { get; set; } = "fr";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<VisitorNote> Notes { get; set; } = new List<VisitorNote>();
}

public class VisitorNote : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string VisitorId { get; set; } = string.Empty;
    public string? AuthorUserId { get; set; }
    public string AuthorName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public Visitor Visitor { get; set; } = null!;
}

public class ConsentRecord : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string VisitorId { get; set; } = string.Empty;
    public string? VisitId { get; set; }
    public string ConsentType { get; set; } = "GDPR_AND_SAFETY";
    public bool Accepted { get; set; }
    public DateTimeOffset AcceptedAt { get; set; } = DateTimeOffset.UtcNow;
    public string Source { get; set; } = "BackOffice";
}

public class Visit : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string VisitorId { get; set; } = string.Empty;
    public string HostEmployeeId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string BuildingId { get; set; } = string.Empty;
    public string? ZoneId { get; set; }
    public string PurposeId { get; set; } = string.Empty;
    public string VisitorTypeId { get; set; } = string.Empty;
    public string? InvitationId { get; set; }
    public string ScheduledDate { get; set; } = string.Empty; // YYYY-MM-DD
    public string ScheduledTime { get; set; } = string.Empty; // HH:mm
    public int ExpectedDurationMinutes { get; set; }
    public DateTimeOffset? ActualCheckInAt { get; set; }
    public DateTimeOffset? ActualCheckOutAt { get; set; }
    public int? ActualDurationMinutes { get; set; }
    public string Status { get; set; } = "Scheduled";
    public string? BadgeId { get; set; }
    public bool ComplianceAccepted { get; set; }
    public bool SafetyAccepted { get; set; }
    public string Source { get; set; } = "BackOffice"; // BackOffice | Invitation | Kiosk | WalkIn
    public string? Notes { get; set; }
    public string? RejectionReason { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }
}

public class Invitation : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string QrTokenHash { get; set; } = string.Empty;
    public string QrTokenPreview { get; set; } = string.Empty;
    public DateTimeOffset QrExpiresAt { get; set; }
    public DateTimeOffset? QrUsedAt { get; set; }
    public DateTimeOffset? QrRevokedAt { get; set; }
    public string VisitorId { get; set; } = string.Empty;
    public string HostEmployeeId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string BuildingId { get; set; } = string.Empty;
    public List<string> AllowedZoneIds { get; set; } = new();
    public string PurposeId { get; set; } = string.Empty;
    public string ScheduledDate { get; set; } = string.Empty;
    public string ScheduledTime { get; set; } = string.Empty;
    public int DurationMinutes { get; set; }
    public string Instructions { get; set; } = string.Empty;
    public bool RequireCompliance { get; set; }
    public bool RequireSafetyBriefing { get; set; }
    public string Status { get; set; } = "Prepared";
    public DateTimeOffset? ConfirmedByVisitorAt { get; set; }
    public string? TemplateName { get; set; }
    public string CreatedByUserId { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }
}

public class Approval : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? VisitId { get; set; }
    public string? InvitationId { get; set; }
    public string VisitorId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string RequestedByName { get; set; } = string.Empty;
    public string ApproverEmployeeId { get; set; } = string.Empty;
    public string Status { get; set; } = "Pending"; // Pending | Approved | Rejected
    public string? DecisionReason { get; set; }
    public DateTimeOffset? DecidedAt { get; set; }
    public string? DecidedByUserId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public uint RowVersion { get; set; }
}
