using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class BadgeTemplate : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Category { get; set; } = "Standard";
    public string AccentColor { get; set; } = "#4338CA";
    public bool ShowPhoto { get; set; }
    public bool ShowCompany { get; set; } = true;
    public bool ShowHost { get; set; } = true;
    public bool ShowZone { get; set; } = true;
    public bool ShowQrCode { get; set; } = true;
    public string Format { get; set; } = "CR80";
}

public class Badge : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string BadgeNumber { get; set; } = string.Empty;
    public string TemplateId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "Available"; // Available | Assigned | Lost | Damaged | Disabled | Under Maintenance
    public string? AssignedVisitorId { get; set; }
    public string? AssignedVisitId { get; set; }
    public DateTimeOffset? AssignedAt { get; set; }
    public DateTimeOffset? ReturnedAt { get; set; }
    public string? Notes { get; set; }
    public uint RowVersion { get; set; }
}

public class AccessRestriction : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string VisitorId { get; set; } = string.Empty;
    public string VisitorName { get; set; } = string.Empty;
    public string Reason { get; set; } = string.Empty;
    public string StartDate { get; set; } = string.Empty;
    public string? EndDate { get; set; }
    public string Scope { get; set; } = "All Sites"; // All Sites | Site Specific
    public string? SiteId { get; set; }
    public bool Active { get; set; } = true;
    public string CreatedBy { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class Incident : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public string Severity { get; set; } = "Medium";
    public string SiteId { get; set; } = string.Empty;
    public string? ZoneId { get; set; }
    public string? VisitorId { get; set; }
    public string? VisitId { get; set; }
    public string Description { get; set; } = string.Empty;
    public DateTimeOffset ReportedAt { get; set; } = DateTimeOffset.UtcNow;
    public string ReporterName { get; set; } = string.Empty;
    public string AssigneeName { get; set; } = string.Empty;
    public string Status { get; set; } = "Open";

    public ICollection<IncidentHistoryEntry> History { get; set; } = new List<IncidentHistoryEntry>();
}

public class IncidentHistoryEntry : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string IncidentId { get; set; } = string.Empty;
    public DateTimeOffset Timestamp { get; set; } = DateTimeOffset.UtcNow;
    public string Actor { get; set; } = string.Empty;
    public string Note { get; set; } = string.Empty;
    public Incident Incident { get; set; } = null!;
}

public class NotificationItem : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string? RecipientUserId { get; set; }
    public string Category { get; set; } = "System";
    public string Title { get; set; } = string.Empty;
    public string Message { get; set; } = string.Empty;
    public string? SiteId { get; set; }
    public string? EntityType { get; set; }
    public string? EntityId { get; set; }
    public string? TargetRoute { get; set; }
    public bool Read { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class ActivityLog : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public DateTimeOffset Timestamp { get; set; } = DateTimeOffset.UtcNow;
    public string? ActorUserId { get; set; }
    public string ActorName { get; set; } = string.Empty;
    public string ActorRole { get; set; } = string.Empty;
    public string? SiteId { get; set; }
    public string Action { get; set; } = string.Empty;
    public string EntityType { get; set; } = string.Empty;
    public string EntityId { get; set; } = string.Empty;
    public string Details { get; set; } = string.Empty;
    public string Outcome { get; set; } = "Success";
}
