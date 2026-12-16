using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class Organization
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Slug { get; set; } = string.Empty;
    public string Industry { get; set; } = string.Empty;
    public string Country { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class CompanySettings : ITenantScoped
{
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string LegalName { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string Country { get; set; } = string.Empty;
    public string ContactEmail { get; set; } = string.Empty;
    public string ContactPhone { get; set; } = string.Empty;
    public string DefaultLanguage { get; set; } = "fr";
    public string DefaultTimezone { get; set; } = "Europe/Paris";
    public string DateFormat { get; set; } = "DD/MM/YYYY";
    public bool RequireVisitorEmail { get; set; }
    public bool RequireVisitorPhone { get; set; } = true;
    public bool RequireVisitorCompany { get; set; }
    public bool RequireDocumentRef { get; set; }
}

public class PrivacySettings : ITenantScoped
{
    public string OrganizationId { get; set; } = string.Empty;
    public int RetentionDays { get; set; } = 90;
    public bool MaskDocumentReferences { get; set; } = true;
    public bool ShowVisitorDirectoryToAllHosts { get; set; } = true;
    public bool RequireExplicitGdprConsent { get; set; } = true;
    public string PolicySummary { get; set; } = string.Empty;
}

public class NotificationPreferences : ITenantScoped
{
    public string UserId { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public bool Arrivals { get; set; } = true;
    public bool Approvals { get; set; } = true;
    public bool Overstays { get; set; } = true;
    public bool Security { get; set; } = true;
    public bool Badges { get; set; } = true;
}
