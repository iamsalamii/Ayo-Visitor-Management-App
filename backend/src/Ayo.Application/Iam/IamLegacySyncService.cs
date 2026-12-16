using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Iam;

public sealed class IamLegacySyncService
{
    private readonly IAppDbContext _db;
    private readonly IClock _clock;

    public IamLegacySyncService(IAppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public async Task SyncUserAsync(User user, bool isNew, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var identifier = user.Email.Trim().ToLowerInvariant();
        var displayName = $"{user.FirstName} {user.LastName}".Trim();

        var person = await _db.Persons
            .FirstOrDefaultAsync(p => p.OrganizationId == user.OrganizationId && p.PrimaryEmail == identifier, ct);
        if (person is null)
        {
            person = new Person
            {
                Id = $"per-{Guid.NewGuid():N}"[..16],
                OrganizationId = user.OrganizationId,
                FirstName = user.FirstName,
                LastName = user.LastName,
                DisplayName = displayName,
                PrimaryEmail = identifier,
                PersonType = "Internal",
                Status = user.Active ? "Active" : "Suspended",
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.Persons.Add(person);
        }
        else
        {
            person.FirstName = user.FirstName;
            person.LastName = user.LastName;
            person.DisplayName = displayName;
            person.Status = user.Active ? "Active" : "Suspended";
            person.UpdatedAt = now;
        }

        var identity = !string.IsNullOrWhiteSpace(user.IdentityId)
            ? await _db.Identities.FirstOrDefaultAsync(i => i.Id == user.IdentityId && i.OrganizationId == user.OrganizationId, ct)
            : await _db.Identities.FirstOrDefaultAsync(i => i.OrganizationId == user.OrganizationId && i.Identifier == identifier, ct);

        var ouId = string.IsNullOrWhiteSpace(user.DepartmentId) ? null : $"ou-{user.DepartmentId}";
        var ouExists = ouId is not null && await _db.OrganizationUnits.AnyAsync(o => o.Id == ouId && o.OrganizationId == user.OrganizationId, ct);

        if (identity is null)
        {
            identity = new Identity
            {
                Id = $"idn-{Guid.NewGuid():N}"[..16],
                OrganizationId = user.OrganizationId,
                PersonId = person.Id,
                IdentityType = "Human",
                Identifier = identifier,
                DisplayName = displayName,
                Status = user.Active ? "Active" : "Suspended",
                RiskLevel = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin ? "High" : "Low",
                Source = "Local",
                OrganizationUnitId = ouExists ? ouId : null,
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.Identities.Add(identity);
            _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
            {
                Id = $"idh-{Guid.NewGuid():N}"[..16],
                OrganizationId = user.OrganizationId,
                IdentityId = identity.Id,
                Action = "Created",
                ActorId = "system",
                ActorName = "User Sync",
                Details = $"Identité synchronisée depuis l'utilisateur {identifier}.",
                CreatedAt = now
            });
        }
        else
        {
            identity.DisplayName = displayName;
            identity.Status = user.Active ? "Active" : "Suspended";
            identity.RiskLevel = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin ? "High" : identity.RiskLevel;
            if (ouExists) identity.OrganizationUnitId = ouId;
            identity.UpdatedAt = now;
            if (!isNew)
            {
                _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
                {
                    Id = $"idh-{Guid.NewGuid():N}"[..16],
                    OrganizationId = user.OrganizationId,
                    IdentityId = identity.Id,
                    Action = user.Active ? "Updated" : "Suspended",
                    ActorId = "system",
                    ActorName = "User Sync",
                    Details = $"Mise à jour synchronisée depuis User {user.Id}.",
                    CreatedAt = now
                });
            }
        }
        user.IdentityId = identity.Id;

        var account = !string.IsNullOrWhiteSpace(user.AccountId)
            ? await _db.Accounts.FirstOrDefaultAsync(a => a.Id == user.AccountId && a.OrganizationId == user.OrganizationId, ct)
            : await _db.Accounts.FirstOrDefaultAsync(a => a.OrganizationId == user.OrganizationId && (a.LegacyUserId == user.Id || a.Username == identifier), ct);

        var isPriv = user.RoleId is RoleIds.SuperAdmin or RoleIds.OrgAdmin;
        if (account is null)
        {
            account = new Account
            {
                Id = $"acc-{Guid.NewGuid():N}"[..16],
                OrganizationId = user.OrganizationId,
                IdentityId = identity.Id,
                LegacyUserId = user.Id,
                Username = identifier,
                AccountType = isPriv ? "Privileged" : "Workforce",
                Status = user.Active ? "Active" : "Disabled",
                IsPrivileged = isPriv,
                IsOrphaned = false,
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.Accounts.Add(account);
        }
        else
        {
            account.IdentityId = identity.Id;
            account.LegacyUserId = user.Id;
            account.IsPrivileged = isPriv;
            account.AccountType = isPriv ? "Privileged" : "Workforce";
            account.Status = user.Active ? "Active" : "Disabled";
            account.IsOrphaned = false;
            account.UpdatedAt = now;
        }
        user.AccountId = account.Id;

        if (!user.Active)
        {
            await RevokeUserSessionsAndTokensAsync(user.OrganizationId, user.Id, ct);
        }
    }

    public async Task SyncEmployeeAsync(Employee emp, CancellationToken ct)
    {
        var identifier = (emp.Email ?? string.Empty).Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(identifier)) return;

        var now = _clock.UtcNow;
        var displayName = $"{emp.FirstName} {emp.LastName}".Trim();
        var isActive = string.Equals(emp.Status, "Active", StringComparison.OrdinalIgnoreCase);

        var person = await _db.Persons
            .FirstOrDefaultAsync(p => p.OrganizationId == emp.OrganizationId && p.PrimaryEmail == identifier, ct);
        if (person is null)
        {
            person = new Person
            {
                Id = $"per-{Guid.NewGuid():N}"[..16],
                OrganizationId = emp.OrganizationId,
                FirstName = emp.FirstName,
                LastName = emp.LastName,
                DisplayName = displayName,
                PrimaryEmail = identifier,
                Phone = emp.Phone,
                PersonType = "Internal",
                Status = isActive ? "Active" : "Suspended",
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.Persons.Add(person);
        }
        else
        {
            person.FirstName = emp.FirstName;
            person.LastName = emp.LastName;
            person.DisplayName = displayName;
            person.Phone = emp.Phone;
            person.Status = isActive ? "Active" : "Suspended";
            person.UpdatedAt = now;
        }

        var identity = !string.IsNullOrWhiteSpace(emp.IdentityId)
            ? await _db.Identities.FirstOrDefaultAsync(i => i.Id == emp.IdentityId && i.OrganizationId == emp.OrganizationId, ct)
            : await _db.Identities.FirstOrDefaultAsync(i => i.OrganizationId == emp.OrganizationId && i.Identifier == identifier, ct);

        if (identity is null)
        {
            identity = new Identity
            {
                Id = $"idn-{Guid.NewGuid():N}"[..16],
                OrganizationId = emp.OrganizationId,
                PersonId = person.Id,
                IdentityType = "Human",
                Identifier = identifier,
                DisplayName = displayName,
                Status = isActive ? "Active" : "Suspended",
                RiskLevel = "Low",
                Source = "HR",
                CreatedAt = now,
                UpdatedAt = now
            };
            _db.Identities.Add(identity);
        }
        else
        {
            identity.DisplayName = displayName;
            identity.Status = isActive ? "Active" : "Suspended";
            identity.UpdatedAt = now;
        }
        emp.IdentityId = identity.Id;
    }

    public async Task RevokeUserSessionsAndTokensAsync(string orgId, string userId, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var sessions = await _db.AuthSessions
            .Where(s => s.OrganizationId == orgId && s.UserId == userId && s.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var s in sessions) s.RevokedAt = now;

        var tokens = await _db.RefreshTokens
            .Where(t => t.OrganizationId == orgId && t.UserId == userId && t.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var t in tokens) t.RevokedAt = now;
    }
}
