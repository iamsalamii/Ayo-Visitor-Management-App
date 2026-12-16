using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

// --- LOT 6: PROVISIONING & SCIM 2.0 ---
public class ScimToken : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string TokenHash { get; set; } = string.Empty;
    public string Prefix { get; set; } = string.Empty;
    public bool Active { get; set; } = true;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastUsedAt { get; set; }
}

public class ConnectorConfig : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ConnectorType { get; set; } = "SCIM2"; // SCIM2 | EntraID | ActiveDirectory | LDAP | GoogleWorkspace | Webhook
    public string EndpointUrl { get; set; } = string.Empty;
    public string? ProtectedAuthSecret { get; set; }
    public string Status { get; set; } = "Configured"; // Configured | Disabled
    public DateTimeOffset? LastTestedAt { get; set; }
    public string? LastTestStatus { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class ProvisioningJob : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string ConnectorId { get; set; } = string.Empty;
    public string IdempotencyKey { get; set; } = string.Empty;
    public string Operation { get; set; } = "Sync"; // Create | Update | Deprovision | Sync
    public string TargetIdentifier { get; set; } = string.Empty;
    public string Status { get; set; } = "Succeeded"; // Pending | Succeeded | Failed
    public int Attempts { get; set; } = 1;
    public int MaxRetries { get; set; } = 3;
    public DateTimeOffset? NextRetryAt { get; set; }
    public string? ErrorMessage { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? CompletedAt { get; set; }
}

public class SyncLog : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string JobId { get; set; } = string.Empty;
    public string Level { get; set; } = "Info"; // Info | Warning | Error
    public string Message { get; set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

// --- LOT 7: PHYSICAL ACCESS UNIFICATION ---
public class AccessPoint : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string ZoneId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string ControllerType { get; set; } = "Virtual"; // Virtual | OSDP | Wiegand | MQTT
    public string Status { get; set; } = "Online"; // Online | Offline | Maintenance
}

public class PhysicalAccessGrant : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string IdentityId { get; set; } = string.Empty;
    public string AccessPointId { get; set; } = string.Empty;
    public string? BadgeId { get; set; }
    public string GrantType { get; set; } = "Permanent"; // Permanent | Temporary | Visitor
    public string Status { get; set; } = "Active"; // Active | Revoked | Expired
    public DateTimeOffset ValidFrom { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ValidUntil { get; set; }
    public string? AllowedDaysCsv { get; set; } // e.g. "Mon,Tue,Wed,Thu,Fri"
    public int? StartHourUtc { get; set; }
    public int? EndHourUtc { get; set; }
    public string? AccessGroupCode { get; set; }
}

public class PhysicalAccessEvent : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string AccessPointId { get; set; } = string.Empty;
    public string? IdentityId { get; set; }
    public string? BadgeId { get; set; }
    public string Result { get; set; } = "Granted"; // Granted | Denied
    public string Reason { get; set; } = string.Empty;
    public DateTimeOffset OccurredAt { get; set; } = DateTimeOffset.UtcNow;
}
