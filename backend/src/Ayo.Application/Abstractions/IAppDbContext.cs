using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;

namespace Ayo.Application.Abstractions;

public interface IAppDbContext
{
    DbSet<Organization> Organizations { get; }
    DbSet<CompanySettings> CompanySettings { get; }
    DbSet<PrivacySettings> PrivacySettings { get; }
    DbSet<NotificationPreferences> NotificationPreferences { get; }
    DbSet<Role> Roles { get; }
    DbSet<RolePermission> RolePermissions { get; }
    DbSet<User> Users { get; }
    DbSet<UserAllowedSite> UserAllowedSites { get; }
    DbSet<RefreshToken> RefreshTokens { get; }
    DbSet<Site> Sites { get; }
    DbSet<Building> Buildings { get; }
    DbSet<Floor> Floors { get; }
    DbSet<Zone> Zones { get; }
    DbSet<ReceptionDesk> ReceptionDesks { get; }
    DbSet<Department> Departments { get; }
    DbSet<Employee> Employees { get; }
    DbSet<VisitorType> VisitorTypes { get; }
    DbSet<VisitPurpose> VisitPurposes { get; }
    DbSet<WorkflowConfig> WorkflowConfigs { get; }
    DbSet<Visitor> Visitors { get; }
    DbSet<VisitorNote> VisitorNotes { get; }
    DbSet<ConsentRecord> ConsentRecords { get; }
    DbSet<Visit> Visits { get; }
    DbSet<Invitation> Invitations { get; }
    DbSet<Approval> Approvals { get; }
    DbSet<BadgeTemplate> BadgeTemplates { get; }
    DbSet<Badge> Badges { get; }
    DbSet<AccessRestriction> AccessRestrictions { get; }
    DbSet<Incident> Incidents { get; }
    DbSet<IncidentHistoryEntry> IncidentHistoryEntries { get; }
    DbSet<NotificationItem> Notifications { get; }
    DbSet<ActivityLog> ActivityLogs { get; }

    // Unified IAM — Lot 1: Identity Core, Directory & Accounts
    DbSet<Person> Persons { get; }
    DbSet<Identity> Identities { get; }
    DbSet<IdentityAttribute> IdentityAttributes { get; }
    DbSet<IdentityHistoryEntry> IdentityHistoryEntries { get; }
    DbSet<OrganizationUnit> OrganizationUnits { get; }
    DbSet<Account> Accounts { get; }
    DbSet<AccountAssignment> AccountAssignments { get; }

    // Unified IAM — Lot 2: Authorization Engine
    DbSet<IamGroup> IamGroups { get; }
    DbSet<IamGroupMember> IamGroupMembers { get; }
    DbSet<IamGroupRole> IamGroupRoles { get; }
    DbSet<IamUserRole> IamUserRoles { get; }
    DbSet<ResourceDefinition> ResourceDefinitions { get; }
    DbSet<ActionDefinition> ActionDefinitions { get; }
    DbSet<AccessPolicy> AccessPolicies { get; }
    DbSet<PolicyDecisionLog> PolicyDecisionLogs { get; }

    // Unified IAM — Lot 3: Enterprise Authentication & MFA
    DbSet<AuthSession> AuthSessions { get; }
    DbSet<MfaEnrollment> MfaEnrollments { get; }
    DbSet<MfaRecoveryCode> MfaRecoveryCodes { get; }
    DbSet<OrgSecurityPolicy> OrgSecurityPolicies { get; }

    // Unified IAM — Lot 4 & 5: Applications & Governance (IGA/SoD)
    DbSet<ConnectedApplication> ConnectedApplications { get; }
    DbSet<ApplicationEntitlement> ApplicationEntitlements { get; }
    DbSet<IdentityEntitlement> IdentityEntitlements { get; }
    DbSet<SoDConstraint> SoDConstraints { get; }
    DbSet<AccessRequest> AccessRequests { get; }
    DbSet<AccessApprovalStep> AccessApprovalSteps { get; }
    DbSet<CertificationCampaign> CertificationCampaigns { get; }
    DbSet<AccessReviewItem> AccessReviewItems { get; }
    DbSet<ApprovalDelegation> ApprovalDelegations { get; }

    // Unified IAM — Lot 6 & 7: Provisioning, SCIM 2.0 & Physical Access
    DbSet<ScimToken> ScimTokens { get; }
    DbSet<ConnectorConfig> ConnectorConfigs { get; }
    DbSet<ProvisioningJob> ProvisioningJobs { get; }
    DbSet<SyncLog> SyncLogs { get; }
    DbSet<AccessPoint> AccessPoints { get; }
    DbSet<PhysicalAccessGrant> PhysicalAccessGrants { get; }
    DbSet<PhysicalAccessEvent> PhysicalAccessEvents { get; }

    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
    Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken cancellationToken = default);
}
