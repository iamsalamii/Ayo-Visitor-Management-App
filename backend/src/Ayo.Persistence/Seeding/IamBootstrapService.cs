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

    public static async Task<bool> BootstrapInitialAdminAsync(
        AppDbContext db,
        IPasswordHasher passwordHasher,
        string email,
        string password,
        string? organizationName = null,
        string? firstName = null,
        string? lastName = null,
        string? siteName = null,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(email) || !email.Contains('@'))
            throw new InvalidOperationException("AYO_BOOTSTRAP_ADMIN_EMAIL / BootstrapAdmin:Email invalide.");
        if (string.IsNullOrWhiteSpace(password) || password.Length < 12)
            throw new InvalidOperationException("AYO_BOOTSTRAP_ADMIN_PASSWORD / BootstrapAdmin:Password doit contenir au moins 12 caractères.");
        if (string.Equals(password, DatabaseSeeder.DefaultDemoPassword, StringComparison.Ordinal))
            throw new InvalidOperationException("Le mot de passe de démonstration ne peut pas être utilisé pour le compte administrateur initial.");

        if (await db.Users.IgnoreQueryFilters().AnyAsync(ct))
            return false;

        var now = DateTimeOffset.UtcNow;
        var org = await db.Organizations.IgnoreQueryFilters().FirstOrDefaultAsync(ct);
        if (org is null)
        {
            var orgName = string.IsNullOrWhiteSpace(organizationName) ? "AYO Enterprise" : organizationName.Trim();
            org = new Organization
            {
                Id = "org-primary",
                Name = orgName,
                Slug = "ayo-enterprise",
                Industry = "Enterprise",
                Country = "France",
                CreatedAt = now
            };
            db.Organizations.Add(org);

            db.CompanySettings.Add(new CompanySettings
            {
                OrganizationId = org.Id,
                Name = orgName,
                LegalName = orgName,
                Address = "Siège social",
                Country = "France",
                ContactEmail = email.Trim().ToLowerInvariant(),
                ContactPhone = "",
                DefaultLanguage = "fr",
                DefaultTimezone = "Europe/Paris",
                DateFormat = "DD/MM/YYYY",
                RequireVisitorEmail = false,
                RequireVisitorPhone = true,
                RequireVisitorCompany = false,
                RequireDocumentRef = false
            });

            db.PrivacySettings.Add(new PrivacySettings
            {
                OrganizationId = org.Id,
                RetentionDays = 90,
                MaskDocumentReferences = true,
                ShowVisitorDirectoryToAllHosts = true,
                RequireExplicitGdprConsent = true,
                PolicySummary = "Politique de confidentialité configurée par défaut."
            });

            db.Roles.AddRange(DatabaseSeeder.BuildDefaultRoles(org.Id));

            db.Sites.Add(new Site
            {
                Id = "site-primary",
                OrganizationId = org.Id,
                Name = string.IsNullOrWhiteSpace(siteName) ? "Siège Principal" : siteName.Trim(),
                Code = "HQ-01",
                Address = "Siège social",
                City = "Paris",
                Country = "France",
                Timezone = "Europe/Paris",
                DefaultLanguage = "fr",
                Currency = "EUR",
                OpeningHours = "08:00 - 19:00",
                MainReceptionName = "Accueil Principal",
                Status = "Active"
            });
        }
        else if (!await db.Roles.IgnoreQueryFilters().AnyAsync(r => r.Id == RoleIds.SuperAdmin, ct))
        {
            db.Roles.AddRange(DatabaseSeeder.BuildDefaultRoles(org.Id));
        }

        var fn = string.IsNullOrWhiteSpace(firstName) ? "Platform" : firstName.Trim();
        var ln = string.IsNullOrWhiteSpace(lastName) ? "Admin" : lastName.Trim();
        var normalizedEmail = email.Trim().ToLowerInvariant();
        var adminUser = new User
        {
            Id = $"usr-adm-{Guid.NewGuid():N}"[..16],
            OrganizationId = org.Id,
            FirstName = fn,
            LastName = ln,
            Email = normalizedEmail,
            RoleId = RoleIds.SuperAdmin,
            AllSitesAccess = true,
            AvatarInitials = $"{char.ToUpperInvariant(fn[0])}{char.ToUpperInvariant(ln[0])}",
            Title = "Super Administrateur",
            PasswordHash = passwordHasher.Hash(password),
            Active = true,
            CreatedAt = now
        };
        db.Users.Add(adminUser);
        db.NotificationPreferences.Add(new NotificationPreferences
        {
            UserId = adminUser.Id,
            OrganizationId = org.Id
        });

        await db.SaveChangesAsync(ct);
        await EnsureInitializedAsync(db, ct);
        return true;
    }
}
