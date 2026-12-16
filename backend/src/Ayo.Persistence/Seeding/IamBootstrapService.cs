using Ayo.Application.Abstractions;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Persistence.Seeding;

public static class IamBootstrapService
{
    private static readonly string[] Lot1AdminPermissions =
    [
        PermissionKeys.IamIdentitiesView,
        PermissionKeys.IamIdentitiesManage,
        PermissionKeys.IamDirectoryManage,
        PermissionKeys.IamAccountsManage,
        PermissionKeys.IamAuthorizationView,
        PermissionKeys.IamAuthorizationManage,
        PermissionKeys.IamAuthManage,
        PermissionKeys.IamAppsManage,
        PermissionKeys.IamGovernanceView,
        PermissionKeys.IamGovernanceManage,
        PermissionKeys.IamProvisioningManage,
        PermissionKeys.IamPhysicalManage
    ];

    public static async Task EnsureInitializedAsync(AppDbContext db, CancellationToken ct = default)
    {
        // 1. Ensure admin & audit roles in existing orgs receive new IAM permissions idempotently
        var roles = await db.Roles.IgnoreQueryFilters()
            .Include(r => r.RolePermissions)
            .ToListAsync(ct);

        foreach (var role in roles)
        {
            IEnumerable<string> targetPerms = role.Id switch
            {
                RoleIds.SuperAdmin or RoleIds.OrgAdmin => Lot1AdminPermissions,
                RoleIds.SecurityOfficer or RoleIds.Auditor => [PermissionKeys.IamIdentitiesView, PermissionKeys.IamAuthorizationView, PermissionKeys.IamGovernanceView],
                _ => Array.Empty<string>()
            };

            foreach (var perm in targetPerms)
            {
                if (!role.RolePermissions.Any(rp => rp.PermissionKey == perm))
                {
                    db.RolePermissions.Add(new RolePermission { RoleId = role.Id, PermissionKey = perm });
                }
            }
        }

        // 2. Backfill OrganizationUnits from Departments
        var departments = await db.Departments.IgnoreQueryFilters().ToListAsync(ct);
        var existingUnits = await db.OrganizationUnits.IgnoreQueryFilters().ToListAsync(ct);

        foreach (var dept in departments)
        {
            if (!existingUnits.Any(u => u.OrganizationId == dept.OrganizationId && u.Code == dept.Code))
            {
                var unit = new OrganizationUnit
                {
                    Id = $"ou-{dept.Id}",
                    OrganizationId = dept.OrganizationId,
                    Code = dept.Code,
                    Name = dept.Name,
                    UnitType = "Department",
                    SiteId = dept.SiteId,
                    Active = true,
                    CreatedAt = DateTimeOffset.UtcNow
                };
                db.OrganizationUnits.Add(unit);
                existingUnits.Add(unit);
            }
        }

        // 3. Backfill Person + Identity + Account from existing Users
        var users = await db.Users.IgnoreQueryFilters().ToListAsync(ct);
        var identities = await db.Identities.IgnoreQueryFilters().ToListAsync(ct);
        var accounts = await db.Accounts.IgnoreQueryFilters().ToListAsync(ct);
        var persons = await db.Persons.IgnoreQueryFilters().ToListAsync(ct);

        foreach (var user in users)
        {
            var identifier = user.Email.Trim().ToLowerInvariant();
            var identity = identities.FirstOrDefault(i => i.OrganizationId == user.OrganizationId && i.Identifier == identifier);

            if (identity is null)
            {
                var person = persons.FirstOrDefault(p => p.OrganizationId == user.OrganizationId && p.PrimaryEmail == identifier);
                if (person is null)
                {
                    person = new Person
                    {
                        Id = $"per-{Guid.NewGuid():N}"[..16],
                        OrganizationId = user.OrganizationId,
                        FirstName = user.FirstName,
                        LastName = user.LastName,
                        DisplayName = $"{user.FirstName} {user.LastName}".Trim(),
                        PrimaryEmail = identifier,
                        PersonType = "Internal",
                        Status = user.Active ? "Active" : "Suspended",
                        CreatedAt = user.CreatedAt,
                        UpdatedAt = DateTimeOffset.UtcNow
                    };
                    db.Persons.Add(person);
                    persons.Add(person);
                }

                var ou = existingUnits.FirstOrDefault(u => u.OrganizationId == user.OrganizationId && u.Id == $"ou-{user.DepartmentId}");
                identity = new Identity
                {
                    Id = $"idn-{Guid.NewGuid():N}"[..16],
                    OrganizationId = user.OrganizationId,
                    PersonId = person.Id,
                    IdentityType = "Human",
                    Identifier = identifier,
                    DisplayName = $"{user.FirstName} {user.LastName}".Trim(),
                    Status = user.Active ? "Active" : "Suspended",
                    RiskLevel = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin ? "High" : "Low",
                    Source = "Local",
                    OrganizationUnitId = ou?.Id,
                    CreatedAt = user.CreatedAt,
                    UpdatedAt = DateTimeOffset.UtcNow
                };
                db.Identities.Add(identity);
                identities.Add(identity);
                db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
                {
                    Id = $"idh-{Guid.NewGuid():N}"[..16],
                    OrganizationId = user.OrganizationId,
                    IdentityId = identity.Id,
                    Action = "Created",
                    ActorId = "system",
                    ActorName = "IAM Backfill",
                    Details = $"Identité initialisée depuis le compte {identifier}."
                });
            }

            if (string.IsNullOrWhiteSpace(user.IdentityId))
                user.IdentityId = identity.Id;

            var account = accounts.FirstOrDefault(a => a.OrganizationId == user.OrganizationId && (a.LegacyUserId == user.Id || a.Username == identifier));
            if (account is null)
            {
                account = new Account
                {
                    Id = $"acc-{Guid.NewGuid():N}"[..16],
                    OrganizationId = user.OrganizationId,
                    IdentityId = identity.Id,
                    LegacyUserId = user.Id,
                    Username = identifier,
                    AccountType = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin ? "Privileged" : "Workforce",
                    Status = user.Active ? "Active" : "Disabled",
                    IsPrivileged = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin,
                    IsOrphaned = false,
                    CreatedAt = user.CreatedAt,
                    UpdatedAt = DateTimeOffset.UtcNow
                };
                db.Accounts.Add(account);
                accounts.Add(account);
            }

            if (string.IsNullOrWhiteSpace(user.AccountId))
                user.AccountId = account.Id;
        }

        // 4. Backfill Person + Identity from Employees without IdentityId
        var employees = await db.Employees.IgnoreQueryFilters().ToListAsync(ct);
        foreach (var emp in employees)
        {
            var identifier = emp.Email.Trim().ToLowerInvariant();
            if (string.IsNullOrWhiteSpace(identifier)) continue;

            var identity = identities.FirstOrDefault(i => i.OrganizationId == emp.OrganizationId && i.Identifier == identifier);
            if (identity is null)
            {
                var person = persons.FirstOrDefault(p => p.OrganizationId == emp.OrganizationId && p.PrimaryEmail == identifier);
                if (person is null)
                {
                    person = new Person
                    {
                        Id = $"per-{Guid.NewGuid():N}"[..16],
                        OrganizationId = emp.OrganizationId,
                        FirstName = emp.FirstName,
                        LastName = emp.LastName,
                        DisplayName = $"{emp.FirstName} {emp.LastName}".Trim(),
                        PrimaryEmail = identifier,
                        Phone = emp.Phone,
                        PersonType = "Internal",
                        Status = emp.Status == "Active" ? "Active" : "Suspended",
                        CreatedAt = DateTimeOffset.UtcNow,
                        UpdatedAt = DateTimeOffset.UtcNow
                    };
                    db.Persons.Add(person);
                    persons.Add(person);
                }

                var ou = existingUnits.FirstOrDefault(u => u.OrganizationId == emp.OrganizationId && u.Id == $"ou-{emp.DepartmentId}");
                identity = new Identity
                {
                    Id = $"idn-{Guid.NewGuid():N}"[..16],
                    OrganizationId = emp.OrganizationId,
                    PersonId = person.Id,
                    IdentityType = "Human",
                    Identifier = identifier,
                    DisplayName = $"{emp.FirstName} {emp.LastName}".Trim(),
                    Status = emp.Status == "Active" ? "Active" : "Suspended",
                    RiskLevel = "Low",
                    Source = "HR",
                    OrganizationUnitId = ou?.Id,
                    CreatedAt = DateTimeOffset.UtcNow,
                    UpdatedAt = DateTimeOffset.UtcNow
                };
                db.Identities.Add(identity);
                identities.Add(identity);
            }

            if (string.IsNullOrWhiteSpace(emp.IdentityId))
                emp.IdentityId = identity.Id;
        }

        await db.SaveChangesAsync(ct);
    }

    public static async Task MigrateLegacyTotpSecretsAsync(AppDbContext db, ISecretProtector protector, CancellationToken ct = default)
    {
        var totpEnrollments = await db.MfaEnrollments.IgnoreQueryFilters()
            .Where(m => m.FactorType == "TOTP" && m.SecretBase32 != null && m.SecretBase32 != "")
            .ToListAsync(ct);

        bool changed = false;
        foreach (var enrollment in totpEnrollments)
        {
            if (!protector.IsProtected(enrollment.SecretBase32))
            {
                enrollment.SecretBase32 = protector.MigrateToProtected(enrollment.SecretBase32!);
                changed = true;
            }
        }

        if (changed)
            await db.SaveChangesAsync(ct);
    }
}
