namespace Ayo.Domain.Permissions;

public static class PermissionKeys
{
    public const string VisitorsView = "visitors.view";
    public const string VisitorsCreate = "visitors.create";
    public const string VisitorsUpdate = "visitors.update";
    public const string VisitorsArchive = "visitors.archive";
    public const string VisitsView = "visits.view";
    public const string VisitsCreate = "visits.create";
    public const string VisitsApprove = "visits.approve";
    public const string VisitsReject = "visits.reject";
    public const string VisitsCheckin = "visits.checkin";
    public const string VisitsCheckout = "visits.checkout";
    public const string InvitationsCreate = "invitations.create";
    public const string InvitationsCancel = "invitations.cancel";
    public const string BadgesAssign = "badges.assign";
    public const string BadgesManage = "badges.manage";
    public const string SitesView = "sites.view";
    public const string SitesManage = "sites.manage";
    public const string SecurityView = "security.view";
    public const string IncidentsManage = "incidents.manage";
    public const string ReportsView = "reports.view";
    public const string ReportsExport = "reports.export";
    public const string UsersManage = "users.manage";
    public const string RolesManage = "roles.manage";
    public const string SettingsManage = "settings.manage";
    public const string IamIdentitiesView = "iam.identities.view";
    public const string IamIdentitiesManage = "iam.identities.manage";
    public const string IamDirectoryManage = "iam.directory.manage";
    public const string IamAccountsManage = "iam.accounts.manage";
    public const string IamAuthorizationView = "iam.authorization.view";
    public const string IamAuthorizationManage = "iam.authorization.manage";
    public const string IamAuthManage = "iam.auth.manage";
    public const string IamAppsManage = "iam.apps.manage";
    public const string IamGovernanceView = "iam.governance.view";
    public const string IamGovernanceManage = "iam.governance.manage";
    public const string IamProvisioningManage = "iam.provisioning.manage";
    public const string IamPhysicalManage = "iam.physical.manage";

    public static readonly IReadOnlyList<string> All =
    [
        VisitorsView, VisitorsCreate, VisitorsUpdate, VisitorsArchive,
        VisitsView, VisitsCreate, VisitsApprove, VisitsReject,
        VisitsCheckin, VisitsCheckout, InvitationsCreate, InvitationsCancel,
        BadgesAssign, BadgesManage, SitesView, SitesManage,
        SecurityView, IncidentsManage, ReportsView, ReportsExport,
        UsersManage, RolesManage, SettingsManage,
        IamIdentitiesView, IamIdentitiesManage, IamDirectoryManage, IamAccountsManage,
        IamAuthorizationView, IamAuthorizationManage, IamAuthManage,
        IamAppsManage, IamGovernanceView, IamGovernanceManage,
        IamProvisioningManage, IamPhysicalManage
    ];
}

public static class RoleIds
{
    public const string SuperAdmin = "super_admin";
    public const string OrgAdmin = "org_admin";
    public const string SiteManager = "site_manager";
    public const string Receptionist = "receptionist";
    public const string SecurityOfficer = "security_officer";
    public const string EmployeeHost = "employee_host";
    public const string FacilityManager = "facility_manager";
    public const string Auditor = "auditor";
}
