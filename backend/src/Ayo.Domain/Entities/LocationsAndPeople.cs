using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class Site : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Address { get; set; } = string.Empty;
    public string City { get; set; } = string.Empty;
    public string Country { get; set; } = string.Empty;
    public string Timezone { get; set; } = "Europe/Paris";
    public string DefaultLanguage { get; set; } = "fr";
    public string Currency { get; set; } = "EUR";
    public string OpeningHours { get; set; } = "07:30 - 20:00";
    public string MainReceptionName { get; set; } = string.Empty;
    public string Status { get; set; } = "Active"; // Active | Maintenance | Inactive
}

public class Building : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string InternalAddress { get; set; } = string.Empty;
}

public class Floor : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string BuildingId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public int LevelNumber { get; set; }
}

public class Zone : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string FloorId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string AccessLevel { get; set; } = "Standard"; // Public | Standard | Restricted | High Security
    public List<string> AllowedVisitorTypeIds { get; set; } = new();
    public int Capacity { get; set; }
    public string RulesSummary { get; set; } = string.Empty;
}

public class ReceptionDesk : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string BuildingId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Status { get; set; } = "Open"; // Open | Closed
    public string? ActiveReceptionistName { get; set; }
}

public class Department : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string? ManagerEmployeeId { get; set; }
}

public class Employee : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string Phone { get; set; } = string.Empty;
    public string DepartmentId { get; set; } = string.Empty;
    public string RoleTitle { get; set; } = string.Empty;
    public string SiteId { get; set; } = string.Empty;
    public string Status { get; set; } = "Active"; // Active | Inactive
    public string Availability { get; set; } = "Available"; // Available | In Meeting | Out of Office | Remote
    public bool IsHost { get; set; }
    public bool NotifyByEmailSim { get; set; } = true;
    public bool NotifyInApp { get; set; } = true;
    public string? IdentityId { get; set; }
}
