using System.Text.Json;
using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Storage;

namespace Ayo.Persistence;

public class AppDbContext : DbContext, IAppDbContext
{
    private readonly ITenantContext _tenantContext;

    public AppDbContext(DbContextOptions<AppDbContext> options, ITenantContext tenantContext)
        : base(options)
    {
        _tenantContext = tenantContext;
    }

    public DbSet<Organization> Organizations => Set<Organization>();
    public DbSet<CompanySettings> CompanySettings => Set<CompanySettings>();
    public DbSet<PrivacySettings> PrivacySettings => Set<PrivacySettings>();
    public DbSet<NotificationPreferences> NotificationPreferences => Set<NotificationPreferences>();
    public DbSet<Role> Roles => Set<Role>();
    public DbSet<RolePermission> RolePermissions => Set<RolePermission>();
    public DbSet<User> Users => Set<User>();
    public DbSet<UserAllowedSite> UserAllowedSites => Set<UserAllowedSite>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<Site> Sites => Set<Site>();
    public DbSet<Building> Buildings => Set<Building>();
    public DbSet<Floor> Floors => Set<Floor>();
    public DbSet<Zone> Zones => Set<Zone>();
    public DbSet<ReceptionDesk> ReceptionDesks => Set<ReceptionDesk>();
    public DbSet<Department> Departments => Set<Department>();
    public DbSet<Employee> Employees => Set<Employee>();
    public DbSet<VisitorType> VisitorTypes => Set<VisitorType>();
    public DbSet<VisitPurpose> VisitPurposes => Set<VisitPurpose>();
    public DbSet<WorkflowConfig> WorkflowConfigs => Set<WorkflowConfig>();
    public DbSet<Visitor> Visitors => Set<Visitor>();
    public DbSet<VisitorNote> VisitorNotes => Set<VisitorNote>();
    public DbSet<ConsentRecord> ConsentRecords => Set<ConsentRecord>();
    public DbSet<Visit> Visits => Set<Visit>();
    public DbSet<Invitation> Invitations => Set<Invitation>();
    public DbSet<Approval> Approvals => Set<Approval>();
    public DbSet<BadgeTemplate> BadgeTemplates => Set<BadgeTemplate>();
    public DbSet<Badge> Badges => Set<Badge>();
    public DbSet<AccessRestriction> AccessRestrictions => Set<AccessRestriction>();
    public DbSet<Incident> Incidents => Set<Incident>();
    public DbSet<IncidentHistoryEntry> IncidentHistoryEntries => Set<IncidentHistoryEntry>();
    public DbSet<NotificationItem> Notifications => Set<NotificationItem>();
    public DbSet<ActivityLog> ActivityLogs => Set<ActivityLog>();

    public DbSet<Person> Persons => Set<Person>();
    public DbSet<Identity> Identities => Set<Identity>();
    public DbSet<IdentityAttribute> IdentityAttributes => Set<IdentityAttribute>();
    public DbSet<IdentityHistoryEntry> IdentityHistoryEntries => Set<IdentityHistoryEntry>();
    public DbSet<OrganizationUnit> OrganizationUnits => Set<OrganizationUnit>();
    public DbSet<Account> Accounts => Set<Account>();
    public DbSet<AccountAssignment> AccountAssignments => Set<AccountAssignment>();

    public DbSet<IamGroup> IamGroups => Set<IamGroup>();
    public DbSet<IamGroupMember> IamGroupMembers => Set<IamGroupMember>();
    public DbSet<IamGroupRole> IamGroupRoles => Set<IamGroupRole>();
    public DbSet<IamUserRole> IamUserRoles => Set<IamUserRole>();
    public DbSet<ResourceDefinition> ResourceDefinitions => Set<ResourceDefinition>();
    public DbSet<ActionDefinition> ActionDefinitions => Set<ActionDefinition>();
    public DbSet<AccessPolicy> AccessPolicies => Set<AccessPolicy>();
    public DbSet<PolicyDecisionLog> PolicyDecisionLogs => Set<PolicyDecisionLog>();

    public DbSet<AuthSession> AuthSessions => Set<AuthSession>();
    public DbSet<MfaEnrollment> MfaEnrollments => Set<MfaEnrollment>();
    public DbSet<MfaRecoveryCode> MfaRecoveryCodes => Set<MfaRecoveryCode>();
    public DbSet<OrgSecurityPolicy> OrgSecurityPolicies => Set<OrgSecurityPolicy>();

    public DbSet<ConnectedApplication> ConnectedApplications => Set<ConnectedApplication>();
    public DbSet<ApplicationEntitlement> ApplicationEntitlements => Set<ApplicationEntitlement>();
    public DbSet<IdentityEntitlement> IdentityEntitlements => Set<IdentityEntitlement>();
    public DbSet<SoDConstraint> SoDConstraints => Set<SoDConstraint>();
    public DbSet<AccessRequest> AccessRequests => Set<AccessRequest>();
    public DbSet<AccessApprovalStep> AccessApprovalSteps => Set<AccessApprovalStep>();
    public DbSet<CertificationCampaign> CertificationCampaigns => Set<CertificationCampaign>();
    public DbSet<AccessReviewItem> AccessReviewItems => Set<AccessReviewItem>();
    public DbSet<ApprovalDelegation> ApprovalDelegations => Set<ApprovalDelegation>();

    public DbSet<ScimToken> ScimTokens => Set<ScimToken>();
    public DbSet<ConnectorConfig> ConnectorConfigs => Set<ConnectorConfig>();
    public DbSet<ProvisioningJob> ProvisioningJobs => Set<ProvisioningJob>();
    public DbSet<SyncLog> SyncLogs => Set<SyncLog>();
    public DbSet<AccessPoint> AccessPoints => Set<AccessPoint>();
    public DbSet<PhysicalAccessGrant> PhysicalAccessGrants => Set<PhysicalAccessGrant>();
    public DbSet<PhysicalAccessEvent> PhysicalAccessEvents => Set<PhysicalAccessEvent>();

    public Task<IDbContextTransaction> BeginTransactionAsync(CancellationToken cancellationToken = default)
        => Database.BeginTransactionAsync(cancellationToken);

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);
        modelBuilder.UseOpenIddict();

        var stringListComparer = new ValueComparer<List<string>>(
            (c1, c2) => (c1 ?? new()).SequenceEqual(c2 ?? new()),
            c => c.Aggregate(0, (a, v) => HashCode.Combine(a, v.GetHashCode())),
            c => c.ToList());

        modelBuilder.Entity<Organization>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.Name).HasMaxLength(200).IsRequired();
            b.Property(x => x.Slug).HasMaxLength(100).IsRequired();
            b.HasIndex(x => x.Slug).IsUnique();
        });

        modelBuilder.Entity<CompanySettings>(b =>
        {
            b.HasKey(x => x.OrganizationId);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
        });

        modelBuilder.Entity<PrivacySettings>(b =>
        {
            b.HasKey(x => x.OrganizationId);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
        });

        modelBuilder.Entity<NotificationPreferences>(b =>
        {
            b.HasKey(x => x.UserId);
            b.Property(x => x.UserId).HasMaxLength(64);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
        });

        modelBuilder.Entity<Role>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
            b.Property(x => x.Code).HasMaxLength(64);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasMany(x => x.RolePermissions).WithOne(x => x.Role).HasForeignKey(x => x.RoleId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<RolePermission>(b =>
        {
            b.HasKey(x => new { x.RoleId, x.PermissionKey });
            b.Property(x => x.RoleId).HasMaxLength(64);
            b.Property(x => x.PermissionKey).HasMaxLength(64);
        });

        modelBuilder.Entity<User>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
            b.Property(x => x.Email).HasMaxLength(256).IsRequired();
            b.HasIndex(x => new { x.OrganizationId, x.Email }).IsUnique();
            b.HasMany(x => x.AllowedSites).WithOne(x => x.User).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<UserAllowedSite>(b =>
        {
            b.HasKey(x => new { x.UserId, x.SiteId });
            b.Property(x => x.UserId).HasMaxLength(64);
            b.Property(x => x.SiteId).HasMaxLength(64);
        });

        modelBuilder.Entity<RefreshToken>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.TokenHash).HasMaxLength(128).IsRequired();
            b.HasIndex(x => x.TokenHash).IsUnique();
            b.HasIndex(x => new { x.UserId, x.ExpiresAt });
        });

        modelBuilder.Entity<Site>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<Building>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.SiteId });
        });

        modelBuilder.Entity<Floor>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.BuildingId });
        });

        modelBuilder.Entity<Zone>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.FloorId });
            b.Property(x => x.AllowedVisitorTypeIds)
                .HasColumnType("jsonb")
                .HasConversion(
                    v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                    v => JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null) ?? new List<string>())
                .Metadata.SetValueComparer(stringListComparer);
        });

        modelBuilder.Entity<ReceptionDesk>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<Department>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<Employee>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.SiteId, x.IsHost });
        });

        modelBuilder.Entity<VisitorType>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<VisitPurpose>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<WorkflowConfig>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.AllowedDefaultZoneIds)
                .HasColumnType("jsonb")
                .HasConversion(
                    v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                    v => JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null) ?? new List<string>())
                .Metadata.SetValueComparer(stringListComparer);
        });

        modelBuilder.Entity<Visitor>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Status });
            b.HasIndex(x => new { x.OrganizationId, x.Email });
            b.HasIndex(x => new { x.OrganizationId, x.LastName, x.FirstName });
            b.HasMany(x => x.Notes).WithOne(x => x.Visitor).HasForeignKey(x => x.VisitorId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<VisitorNote>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<ConsentRecord>(b => b.HasKey(x => x.Id));

        modelBuilder.Entity<Visit>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasIndex(x => new { x.OrganizationId, x.SiteId, x.ScheduledDate, x.Status });
            b.HasIndex(x => new { x.OrganizationId, x.VisitorId });
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<Invitation>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasIndex(x => x.QrTokenHash).IsUnique();
            b.Property(x => x.AllowedZoneIds)
                .HasColumnType("jsonb")
                .HasConversion(
                    v => JsonSerializer.Serialize(v, (JsonSerializerOptions?)null),
                    v => JsonSerializer.Deserialize<List<string>>(v, (JsonSerializerOptions?)null) ?? new List<string>())
                .Metadata.SetValueComparer(stringListComparer);
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<Approval>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.SiteId, x.Status });
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<BadgeTemplate>(b => b.HasKey(x => x.Id));
        modelBuilder.Entity<Badge>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.BadgeNumber }).IsUnique();
            b.HasIndex(x => x.AssignedVisitId)
                .IsUnique()
                .HasFilter("\"Status\" = 'Assigned' AND \"AssignedVisitId\" IS NOT NULL");
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<AccessRestriction>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.VisitorId, x.Active });
        });

        modelBuilder.Entity<Incident>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.SiteId, x.Status });
            b.HasMany(x => x.History).WithOne(x => x.Incident).HasForeignKey(x => x.IncidentId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<IncidentHistoryEntry>(b => b.HasKey(x => x.Id));

        modelBuilder.Entity<NotificationItem>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Read, x.CreatedAt });
        });

        modelBuilder.Entity<ActivityLog>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Timestamp });
        });

        modelBuilder.Entity<Person>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
            b.Property(x => x.PrimaryEmail).HasMaxLength(256);
            b.HasIndex(x => new { x.OrganizationId, x.PrimaryEmail })
                .IsUnique()
                .HasFilter("\"PrimaryEmail\" <> ''");
        });

        modelBuilder.Entity<Identity>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
            b.Property(x => x.Identifier).HasMaxLength(256).IsRequired();
            b.HasIndex(x => new { x.OrganizationId, x.Identifier }).IsUnique();
            b.HasIndex(x => new { x.OrganizationId, x.ExternalId });
            b.HasIndex(x => new { x.OrganizationId, x.PersonId });
            b.HasMany(x => x.Attributes).WithOne().HasForeignKey(x => x.IdentityId).OnDelete(DeleteBehavior.Cascade);
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<IdentityAttribute>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.Key).HasMaxLength(128).IsRequired();
            b.HasIndex(x => new { x.IdentityId, x.Key }).IsUnique();
        });

        modelBuilder.Entity<IdentityHistoryEntry>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.IdentityId, x.CreatedAt });
        });

        modelBuilder.Entity<OrganizationUnit>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.Code).HasMaxLength(64).IsRequired();
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasIndex(x => new { x.OrganizationId, x.ParentUnitId });
        });

        modelBuilder.Entity<Account>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Id).HasMaxLength(64);
            b.Property(x => x.Username).HasMaxLength(256).IsRequired();
            b.HasIndex(x => new { x.OrganizationId, x.Username }).IsUnique();
            b.HasIndex(x => new { x.OrganizationId, x.IdentityId });
            b.HasIndex(x => new { x.OrganizationId, x.LegacyUserId });
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<AccountAssignment>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.AccountId, x.Status });
        });

        modelBuilder.Entity<IamGroup>(b =>
        {
            b.HasKey(x => x.Id);
            b.Property(x => x.Code).HasMaxLength(64).IsRequired();
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasMany(x => x.Members).WithOne().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Cascade);
            b.HasMany(x => x.GroupRoles).WithOne().HasForeignKey(x => x.GroupId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<IamGroupMember>(b => b.HasKey(x => new { x.GroupId, x.IdentityId }));
        modelBuilder.Entity<IamGroupRole>(b => b.HasKey(x => new { x.GroupId, x.RoleId }));

        modelBuilder.Entity<IamUserRole>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.UserId, x.RoleId });
        });

        modelBuilder.Entity<ResourceDefinition>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<ActionDefinition>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<AccessPolicy>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasIndex(x => new { x.OrganizationId, x.Active, x.Priority });
        });

        modelBuilder.Entity<PolicyDecisionLog>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.EvaluatedAt });
        });

        modelBuilder.Entity<AuthSession>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.UserId, x.RevokedAt });
        });

        modelBuilder.Entity<MfaEnrollment>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.UserId, x.FactorType });
        });

        modelBuilder.Entity<MfaRecoveryCode>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.UserId, x.UsedAt });
        });

        modelBuilder.Entity<OrgSecurityPolicy>(b =>
        {
            b.HasKey(x => x.OrganizationId);
            b.Property(x => x.OrganizationId).HasMaxLength(64);
        });

        modelBuilder.Entity<ConnectedApplication>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
            b.HasMany(x => x.Entitlements).WithOne().HasForeignKey(x => x.ApplicationId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<ApplicationEntitlement>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.ApplicationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<IdentityEntitlement>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.IdentityId, x.Status });
        });

        modelBuilder.Entity<SoDConstraint>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<AccessRequest>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Status, x.CreatedAt });
            b.HasMany(x => x.Steps).WithOne().HasForeignKey(x => x.AccessRequestId).OnDelete(DeleteBehavior.Cascade);
            b.Property(x => x.RowVersion).IsRowVersion();
        });

        modelBuilder.Entity<AccessApprovalStep>(b => b.HasKey(x => x.Id));

        modelBuilder.Entity<CertificationCampaign>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasMany(x => x.Items).WithOne().HasForeignKey(x => x.CampaignId).OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AccessReviewItem>(b => b.HasKey(x => x.Id));

        modelBuilder.Entity<ApprovalDelegation>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.DelegateUserId, x.Active });
        });

        modelBuilder.Entity<ScimToken>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => x.TokenHash).IsUnique();
        });

        modelBuilder.Entity<ConnectorConfig>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<ProvisioningJob>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.IdempotencyKey }).IsUnique();
        });

        modelBuilder.Entity<SyncLog>(b => b.HasKey(x => x.Id));

        modelBuilder.Entity<AccessPoint>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique();
        });

        modelBuilder.Entity<PhysicalAccessGrant>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.IdentityId, x.AccessPointId, x.Status });
        });

        modelBuilder.Entity<PhysicalAccessEvent>(b =>
        {
            b.HasKey(x => x.Id);
            b.HasIndex(x => new { x.OrganizationId, x.OccurredAt });
        });

        // Global Multi-Tenant Query Filters: enforced whenever TenantContext.OrganizationId is set
        ApplyTenantFilter<CompanySettings>(modelBuilder);
        ApplyTenantFilter<PrivacySettings>(modelBuilder);
        ApplyTenantFilter<NotificationPreferences>(modelBuilder);
        ApplyTenantFilter<Role>(modelBuilder);
        ApplyTenantFilter<User>(modelBuilder);
        ApplyTenantFilter<RefreshToken>(modelBuilder);
        ApplyTenantFilter<Site>(modelBuilder);
        ApplyTenantFilter<Building>(modelBuilder);
        ApplyTenantFilter<Floor>(modelBuilder);
        ApplyTenantFilter<Zone>(modelBuilder);
        ApplyTenantFilter<ReceptionDesk>(modelBuilder);
        ApplyTenantFilter<Department>(modelBuilder);
        ApplyTenantFilter<Employee>(modelBuilder);
        ApplyTenantFilter<VisitorType>(modelBuilder);
        ApplyTenantFilter<VisitPurpose>(modelBuilder);
        ApplyTenantFilter<WorkflowConfig>(modelBuilder);
        ApplyTenantFilter<Visitor>(modelBuilder);
        ApplyTenantFilter<VisitorNote>(modelBuilder);
        ApplyTenantFilter<ConsentRecord>(modelBuilder);
        ApplyTenantFilter<Visit>(modelBuilder);
        ApplyTenantFilter<Invitation>(modelBuilder);
        ApplyTenantFilter<Approval>(modelBuilder);
        ApplyTenantFilter<BadgeTemplate>(modelBuilder);
        ApplyTenantFilter<Badge>(modelBuilder);
        ApplyTenantFilter<AccessRestriction>(modelBuilder);
        ApplyTenantFilter<Incident>(modelBuilder);
        ApplyTenantFilter<IncidentHistoryEntry>(modelBuilder);
        ApplyTenantFilter<NotificationItem>(modelBuilder);
        ApplyTenantFilter<ActivityLog>(modelBuilder);
        ApplyTenantFilter<Person>(modelBuilder);
        ApplyTenantFilter<Identity>(modelBuilder);
        ApplyTenantFilter<IdentityAttribute>(modelBuilder);
        ApplyTenantFilter<IdentityHistoryEntry>(modelBuilder);
        ApplyTenantFilter<OrganizationUnit>(modelBuilder);
        ApplyTenantFilter<Account>(modelBuilder);
        ApplyTenantFilter<AccountAssignment>(modelBuilder);
        ApplyTenantFilter<IamGroup>(modelBuilder);
        ApplyTenantFilter<IamGroupMember>(modelBuilder);
        ApplyTenantFilter<IamGroupRole>(modelBuilder);
        ApplyTenantFilter<IamUserRole>(modelBuilder);
        ApplyTenantFilter<ResourceDefinition>(modelBuilder);
        ApplyTenantFilter<ActionDefinition>(modelBuilder);
        ApplyTenantFilter<AccessPolicy>(modelBuilder);
        ApplyTenantFilter<PolicyDecisionLog>(modelBuilder);
        ApplyTenantFilter<AuthSession>(modelBuilder);
        ApplyTenantFilter<MfaEnrollment>(modelBuilder);
        ApplyTenantFilter<MfaRecoveryCode>(modelBuilder);
        ApplyTenantFilter<OrgSecurityPolicy>(modelBuilder);
        ApplyTenantFilter<ConnectedApplication>(modelBuilder);
        ApplyTenantFilter<ApplicationEntitlement>(modelBuilder);
        ApplyTenantFilter<IdentityEntitlement>(modelBuilder);
        ApplyTenantFilter<SoDConstraint>(modelBuilder);
        ApplyTenantFilter<AccessRequest>(modelBuilder);
        ApplyTenantFilter<AccessApprovalStep>(modelBuilder);
        ApplyTenantFilter<CertificationCampaign>(modelBuilder);
        ApplyTenantFilter<AccessReviewItem>(modelBuilder);
        ApplyTenantFilter<ApprovalDelegation>(modelBuilder);
        ApplyTenantFilter<ScimToken>(modelBuilder);
        ApplyTenantFilter<ConnectorConfig>(modelBuilder);
        ApplyTenantFilter<ProvisioningJob>(modelBuilder);
        ApplyTenantFilter<SyncLog>(modelBuilder);
        ApplyTenantFilter<AccessPoint>(modelBuilder);
        ApplyTenantFilter<PhysicalAccessGrant>(modelBuilder);
        ApplyTenantFilter<PhysicalAccessEvent>(modelBuilder);
    }

    private void ApplyTenantFilter<T>(ModelBuilder modelBuilder) where T : class, ITenantScoped
    {
        modelBuilder.Entity<T>().HasQueryFilter(e =>
            _tenantContext.OrganizationId == null || e.OrganizationId == _tenantContext.OrganizationId);
    }
}
