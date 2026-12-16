using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Iam;

public sealed record CreatePersonRequest(
    string FirstName, string LastName, string PrimaryEmail, string Phone, string PersonType);

public sealed record UpdatePersonRequest(
    string FirstName, string LastName, string PrimaryEmail, string Phone, string PersonType, string Status);

public sealed record CreateIdentityRequest(
    string? PersonId, string IdentityType, string Identifier, string DisplayName,
    string RiskLevel, string Source, string? OrganizationUnitId, string? ManagerIdentityId,
    DateTimeOffset? ValidFrom, DateTimeOffset? ValidUntil);

public sealed record TransitionIdentityStatusRequest(string Status, string? Reason);
public sealed record SetIdentityAttributeRequest(string Key, string Value, bool IsSensitive);
public sealed record MergeIdentitiesRequest(string SourceIdentityId, string TargetIdentityId, string? Reason);
public sealed record MoveIdentityRequest(string? NewOrganizationUnitId, string? NewManagerIdentityId, string? Reason);
public sealed record OffboardIdentityRequest(string? Reason, bool MarkAccountsOrphaned = false);

public sealed record CreateOrganizationUnitRequest(
    string? ParentUnitId, string Code, string Name, string UnitType, string? ManagerIdentityId, string? SiteId);

public sealed record UpdateOrganizationUnitRequest(
    string? ParentUnitId, string Name, string UnitType, string? ManagerIdentityId, string? SiteId, bool Active);

public sealed record CreateAccountRequest(
    string? IdentityId, string Username, string AccountType, bool IsPrivileged,
    string? OrganizationUnitId, string? SiteId, string Title, DateTimeOffset? ExpiresAt);

public sealed record TransitionAccountStatusRequest(string Status, string? Reason);

public sealed class IamIdentityService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IClock _clock;

    public IamIdentityService(IAppDbContext db, ITenantContext tenant, IAuditService audit, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _clock = clock;
    }

    private string RequireOrg() =>
        _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");

    // --- PERSONS ---
    public async Task<IReadOnlyList<Person>> ListPersonsAsync(string? search, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var q = _db.Persons.AsNoTracking().Where(p => p.OrganizationId == orgId);
        if (!string.IsNullOrWhiteSpace(search))
        {
            var s = search.Trim().ToLowerInvariant();
            q = q.Where(p => p.DisplayName.ToLower().Contains(s) || p.PrimaryEmail.ToLower().Contains(s));
        }
        return await q.OrderBy(p => p.LastName).ThenBy(p => p.FirstName).ToListAsync(ct);
    }

    public async Task<Person> CreatePersonAsync(CreatePersonRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (string.IsNullOrWhiteSpace(req.FirstName) || string.IsNullOrWhiteSpace(req.LastName))
            throw new BusinessRuleException("Prénom et nom sont obligatoires.");

        var now = _clock.UtcNow;
        var person = new Person
        {
            Id = $"per-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            FirstName = req.FirstName.Trim(),
            LastName = req.LastName.Trim(),
            DisplayName = $"{req.FirstName.Trim()} {req.LastName.Trim()}",
            PrimaryEmail = req.PrimaryEmail.Trim().ToLowerInvariant(),
            Phone = req.Phone.Trim(),
            PersonType = string.IsNullOrWhiteSpace(req.PersonType) ? "Internal" : req.PersonType.Trim(),
            Status = "Active",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Persons.Add(person);
        _audit.Record(orgId, "PERSON_CREATED", "Person", person.Id, $"Personne {person.DisplayName} créée.");
        await _db.SaveChangesAsync(ct);
        return person;
    }

    public async Task<Person> UpdatePersonAsync(string id, UpdatePersonRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var person = await _db.Persons.FirstOrDefaultAsync(p => p.Id == id && p.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Personne introuvable.");

        person.FirstName = req.FirstName.Trim();
        person.LastName = req.LastName.Trim();
        person.DisplayName = $"{person.FirstName} {person.LastName}";
        person.PrimaryEmail = req.PrimaryEmail.Trim().ToLowerInvariant();
        person.Phone = req.Phone.Trim();
        person.PersonType = req.PersonType.Trim();
        person.Status = req.Status.Trim();
        person.UpdatedAt = _clock.UtcNow;

        _audit.Record(orgId, "PERSON_UPDATED", "Person", person.Id, $"Personne {person.DisplayName} mise à jour.");
        await _db.SaveChangesAsync(ct);
        return person;
    }

    // --- IDENTITIES ---
    public async Task<IReadOnlyList<Identity>> ListIdentitiesAsync(string? type, string? status, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var q = _db.Identities.AsNoTracking().Include(i => i.Attributes).Where(i => i.OrganizationId == orgId);
        if (!string.IsNullOrWhiteSpace(type)) q = q.Where(i => i.IdentityType == type);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(i => i.Status == status);
        return await q.OrderBy(i => i.DisplayName).ToListAsync(ct);
    }

    public async Task<object> GetIdentityDetailAsync(string id, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identity = await _db.Identities.AsNoTracking().Include(i => i.Attributes)
            .FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité introuvable.");

        var person = identity.PersonId is null
            ? null
            : await _db.Persons.AsNoTracking().FirstOrDefaultAsync(p => p.Id == identity.PersonId && p.OrganizationId == orgId, ct);
        var accounts = await _db.Accounts.AsNoTracking()
            .Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id)
            .ToListAsync(ct);
        var history = await _db.IdentityHistoryEntries.AsNoTracking()
            .Where(h => h.OrganizationId == orgId && h.IdentityId == identity.Id)
            .OrderByDescending(h => h.CreatedAt)
            .Take(50)
            .ToListAsync(ct);

        return new { identity, person, accounts, history };
    }

    public async Task<Identity> CreateIdentityAsync(CreateIdentityRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identifier = req.Identifier.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(identifier))
            throw new BusinessRuleException("L'identifiant unique est obligatoire.");

        if (await _db.Identities.AnyAsync(i => i.OrganizationId == orgId && i.Identifier == identifier, ct))
            throw new ConflictException("Une identité avec cet identifiant existe déjà dans l'organisation.");

        if (!string.IsNullOrWhiteSpace(req.PersonId))
        {
            var personExists = await _db.Persons.AnyAsync(p => p.Id == req.PersonId && p.OrganizationId == orgId, ct);
            if (!personExists) throw new NotFoundException("Personne associée introuvable dans cette organisation.");
        }

        if (!string.IsNullOrWhiteSpace(req.OrganizationUnitId))
        {
            var ouExists = await _db.OrganizationUnits.AnyAsync(o => o.Id == req.OrganizationUnitId && o.OrganizationId == orgId, ct);
            if (!ouExists) throw new NotFoundException("Unité organisationnelle introuvable dans cette organisation.");
        }

        var now = _clock.UtcNow;
        var identity = new Identity
        {
            Id = $"idn-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            PersonId = string.IsNullOrWhiteSpace(req.PersonId) ? null : req.PersonId,
            IdentityType = string.IsNullOrWhiteSpace(req.IdentityType) ? "Human" : req.IdentityType.Trim(),
            Identifier = identifier,
            DisplayName = string.IsNullOrWhiteSpace(req.DisplayName) ? identifier : req.DisplayName.Trim(),
            Status = "Active",
            RiskLevel = string.IsNullOrWhiteSpace(req.RiskLevel) ? "Low" : req.RiskLevel.Trim(),
            Source = string.IsNullOrWhiteSpace(req.Source) ? "Local" : req.Source.Trim(),
            OrganizationUnitId = string.IsNullOrWhiteSpace(req.OrganizationUnitId) ? null : req.OrganizationUnitId,
            ManagerIdentityId = string.IsNullOrWhiteSpace(req.ManagerIdentityId) ? null : req.ManagerIdentityId,
            ValidFrom = req.ValidFrom,
            ValidUntil = req.ValidUntil,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.Identities.Add(identity);
        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Action = "Created",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = $"Identité {identity.Identifier} ({identity.IdentityType}) créée.",
            CreatedAt = now
        });
        _audit.Record(orgId, "IDENTITY_CREATED", "Identity", identity.Id, $"Identité {identity.Identifier} créée.");
        await _db.SaveChangesAsync(ct);
        return identity;
    }

    public async Task<Identity> TransitionIdentityStatusAsync(string id, TransitionIdentityStatusRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identity = await _db.Identities.FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité introuvable.");

        var allowed = new[] { "Active", "Suspended", "Revoked", "Archived" };
        if (!allowed.Contains(req.Status))
            throw new BusinessRuleException("Statut d'identité invalide.");

        var prev = identity.Status;
        identity.Status = req.Status;
        identity.UpdatedAt = _clock.UtcNow;

        if (req.Status is "Suspended" or "Revoked" or "Archived")
        {
            var linkedAccounts = await _db.Accounts.Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id).ToListAsync(ct);
            foreach (var acc in linkedAccounts)
            {
                acc.Status = req.Status == "Suspended" ? "Suspended" : "Disabled";
                acc.UpdatedAt = _clock.UtcNow;
            }

            var linkedUserIds = await _db.Users
                .Where(u => u.OrganizationId == orgId && u.IdentityId == identity.Id)
                .Select(u => u.Id)
                .ToListAsync(ct);
            if (linkedUserIds.Count > 0)
            {
                var now = _clock.UtcNow;
                var sessions = await _db.AuthSessions
                    .Where(s => s.OrganizationId == orgId && linkedUserIds.Contains(s.UserId) && s.RevokedAt == null)
                    .ToListAsync(ct);
                foreach (var s in sessions) s.RevokedAt = now;

                var tokens = await _db.RefreshTokens
                    .Where(t => t.OrganizationId == orgId && linkedUserIds.Contains(t.UserId) && t.RevokedAt == null)
                    .ToListAsync(ct);
                foreach (var t in tokens) t.RevokedAt = now;
            }
        }

        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Action = $"Status:{req.Status}",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = $"Transition {prev} -> {req.Status}. {req.Reason}".Trim(),
            CreatedAt = _clock.UtcNow
        });
        _audit.Record(orgId, "IDENTITY_STATUS_CHANGED", "Identity", identity.Id, $"Identité {identity.Identifier} : {prev} -> {req.Status}.");
        await _db.SaveChangesAsync(ct);
        return identity;
    }

    public async Task<IdentityAttribute> SetIdentityAttributeAsync(string identityId, SetIdentityAttributeRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identity = await _db.Identities.FirstOrDefaultAsync(i => i.Id == identityId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité introuvable.");

        var key = req.Key.Trim();
        if (string.IsNullOrWhiteSpace(key)) throw new BusinessRuleException("Clé d'attribut requise.");

        var existing = await _db.IdentityAttributes.FirstOrDefaultAsync(a => a.IdentityId == identity.Id && a.OrganizationId == orgId && a.Key == key, ct);
        if (existing is not null)
        {
            existing.Value = req.Value;
            existing.IsSensitive = req.IsSensitive;
            existing.UpdatedAt = _clock.UtcNow;
            await _db.SaveChangesAsync(ct);
            return existing;
        }

        var attr = new IdentityAttribute
        {
            Id = $"ida-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Key = key,
            Value = req.Value,
            IsSensitive = req.IsSensitive,
            UpdatedAt = _clock.UtcNow
        };
        _db.IdentityAttributes.Add(attr);
        await _db.SaveChangesAsync(ct);
        return attr;
    }

    public async Task<Identity> MergeIdentitiesAsync(MergeIdentitiesRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (req.SourceIdentityId == req.TargetIdentityId)
            throw new BusinessRuleException("Les deux identités doivent être distinctes.");

        var source = await _db.Identities.FirstOrDefaultAsync(i => i.Id == req.SourceIdentityId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité source introuvable.");
        var target = await _db.Identities.FirstOrDefaultAsync(i => i.Id == req.TargetIdentityId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité cible introuvable.");

        if (source.Status == "Archived")
            throw new BusinessRuleException("L'identité source est déjà archivée.");
        if (target.Status == "Archived")
            throw new BusinessRuleException("Impossible de fusionner vers une identité cible archivée.");

        await using var tx = await _db.BeginTransactionAsync(ct);
        var now = _clock.UtcNow;

        // 1. Migrate Accounts
        var sourceAccounts = await _db.Accounts.Where(a => a.OrganizationId == orgId && a.IdentityId == source.Id).ToListAsync(ct);
        foreach (var acc in sourceAccounts)
        {
            acc.IdentityId = target.Id;
            acc.IsOrphaned = false;
            acc.UpdatedAt = now;
        }

        // 2. Migrate non-conflicting IdentityAttributes
        var targetAttrKeys = (await _db.IdentityAttributes.AsNoTracking()
            .Where(a => a.OrganizationId == orgId && a.IdentityId == target.Id)
            .Select(a => a.Key)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        var sourceAttrs = await _db.IdentityAttributes.Where(a => a.OrganizationId == orgId && a.IdentityId == source.Id).ToListAsync(ct);
        foreach (var attr in sourceAttrs)
        {
            if (!targetAttrKeys.Contains(attr.Key))
            {
                attr.IdentityId = target.Id;
                attr.UpdatedAt = now;
            }
            else
            {
                _db.IdentityAttributes.Remove(attr);
            }
        }

        // 3. Migrate IamGroupMembers (avoiding duplicates)
        var targetGroups = (await _db.IamGroupMembers.AsNoTracking()
            .Where(m => m.OrganizationId == orgId && m.IdentityId == target.Id)
            .Select(m => m.GroupId)
            .ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);
        var sourceMemberships = await _db.IamGroupMembers.Where(m => m.OrganizationId == orgId && m.IdentityId == source.Id).ToListAsync(ct);
        foreach (var gm in sourceMemberships)
        {
            _db.IamGroupMembers.Remove(gm);
            if (!targetGroups.Contains(gm.GroupId))
            {
                _db.IamGroupMembers.Add(new IamGroupMember { GroupId = gm.GroupId, IdentityId = target.Id, OrganizationId = orgId, AddedAt = gm.AddedAt });
                targetGroups.Add(gm.GroupId);
            }
        }

        // 4. Migrate IdentityEntitlements with deduplication on active (ApplicationId, EntitlementId)
        var targetActiveEntitlements = await _db.IdentityEntitlements
            .Where(e => e.OrganizationId == orgId && e.IdentityId == target.Id && e.Status == "Active")
            .ToListAsync(ct);
        var targetEntMap = targetActiveEntitlements
            .GroupBy(e => (e.ApplicationId, e.EntitlementId))
            .ToDictionary(g => g.Key, g => g.First());

        var sourceEntitlements = await _db.IdentityEntitlements
            .Where(e => e.OrganizationId == orgId && e.IdentityId == source.Id)
            .ToListAsync(ct);
        int migratedEntCount = 0;
        int deduplicatedEntCount = 0;
        foreach (var ent in sourceEntitlements)
        {
            if (ent.Status == "Active" && targetEntMap.TryGetValue((ent.ApplicationId, ent.EntitlementId), out var existingTargetEnt))
            {
                // Keep the most favorable expiration on target and revoke the duplicate
                if (ent.ExpiresAt is null || (existingTargetEnt.ExpiresAt is not null && ent.ExpiresAt > existingTargetEnt.ExpiresAt))
                    existingTargetEnt.ExpiresAt = ent.ExpiresAt;
                ent.Status = "Revoked";
                deduplicatedEntCount++;
            }
            else
            {
                ent.IdentityId = target.Id;
                if (ent.Status == "Active")
                    targetEntMap[(ent.ApplicationId, ent.EntitlementId)] = ent;
                migratedEntCount++;
            }
        }

        // 5. Migrate PhysicalAccessGrants with deduplication on active (AccessPointId, GrantType)
        var targetActiveGrants = await _db.PhysicalAccessGrants
            .Where(g => g.OrganizationId == orgId && g.IdentityId == target.Id && g.Status == "Active")
            .ToListAsync(ct);
        var targetGrantKeys = targetActiveGrants
            .Select(g => (g.AccessPointId, g.GrantType))
            .ToHashSet();

        var sourceGrants = await _db.PhysicalAccessGrants
            .Where(g => g.OrganizationId == orgId && g.IdentityId == source.Id)
            .ToListAsync(ct);
        foreach (var g in sourceGrants)
        {
            if (g.Status == "Active" && targetGrantKeys.Contains((g.AccessPointId, g.GrantType)))
            {
                g.Status = "Revoked";
            }
            else
            {
                g.IdentityId = target.Id;
                if (g.Status == "Active")
                    targetGrantKeys.Add((g.AccessPointId, g.GrantType));
            }
        }

        // 6. Migrate secondary IGA & Directory references: AccessRequests, AccessReviewItems, OrganizationUnits
        var sourceTargetRequests = await _db.AccessRequests
            .Where(r => r.OrganizationId == orgId && r.TargetIdentityId == source.Id)
            .ToListAsync(ct);
        foreach (var r in sourceTargetRequests) r.TargetIdentityId = target.Id;

        var sourceRequesterRequests = await _db.AccessRequests
            .Where(r => r.OrganizationId == orgId && r.RequesterIdentityId == source.Id)
            .ToListAsync(ct);
        foreach (var r in sourceRequesterRequests) r.RequesterIdentityId = target.Id;

        var targetPendingReviews = (await _db.AccessReviewItems.AsNoTracking()
            .Where(i => i.OrganizationId == orgId && i.IdentityId == target.Id && i.Decision == "Pending")
            .Select(i => new { i.CampaignId, i.EntitlementId })
            .ToListAsync(ct))
            .Select(x => (x.CampaignId, x.EntitlementId))
            .ToHashSet();
        var sourceReviewItems = await _db.AccessReviewItems
            .Where(i => i.OrganizationId == orgId && i.IdentityId == source.Id)
            .ToListAsync(ct);
        foreach (var item in sourceReviewItems)
        {
            if (item.Decision == "Pending" && targetPendingReviews.Contains((item.CampaignId, item.EntitlementId)))
            {
                _db.AccessReviewItems.Remove(item);
            }
            else
            {
                item.IdentityId = target.Id;
                if (item.Decision == "Pending")
                    targetPendingReviews.Add((item.CampaignId, item.EntitlementId));
            }
        }

        var managedUnits = await _db.OrganizationUnits
            .Where(u => u.OrganizationId == orgId && u.ManagerIdentityId == source.Id)
            .ToListAsync(ct);
        foreach (var unit in managedUnits) unit.ManagerIdentityId = target.Id;

        // 7. Update legacy User & Employee links
        var linkedUsers = await _db.Users.Where(u => u.OrganizationId == orgId && u.IdentityId == source.Id).ToListAsync(ct);
        foreach (var u in linkedUsers) u.IdentityId = target.Id;
        var linkedEmps = await _db.Employees.Where(e => e.OrganizationId == orgId && e.IdentityId == source.Id).ToListAsync(ct);
        foreach (var e in linkedEmps) e.IdentityId = target.Id;

        source.Status = "Archived";
        source.UpdatedAt = now;

        var mergeSummary = $"Fusion complète depuis {source.Identifier} ({sourceAccounts.Count} comptes, {migratedEntCount} entitlements transférés, {deduplicatedEntCount} dédupliqués, {sourceTargetRequests.Count} demandes, {sourceReviewItems.Count} revues, {managedUnits.Count} unités). {req.Reason}".Trim();
        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = target.Id,
            Action = "Merged",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = mergeSummary,
            CreatedAt = now
        });
        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = source.Id,
            Action = "MergedInto",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = $"Archivée suite à fusion vers {target.Identifier} ({target.Id}). {req.Reason}".Trim(),
            CreatedAt = now
        });
        _audit.Record(orgId, "IDENTITY_MERGED", "Identity", target.Id, $"Identité {source.Identifier} fusionnée vers {target.Identifier}.");
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return target;
    }

    public async Task<Identity> MoveIdentityAsync(string id, MoveIdentityRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identity = await _db.Identities.FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité introuvable.");

        if (!string.IsNullOrWhiteSpace(req.NewOrganizationUnitId))
        {
            var ouOk = await _db.OrganizationUnits.AnyAsync(u => u.Id == req.NewOrganizationUnitId && u.OrganizationId == orgId && u.Active, ct);
            if (!ouOk) throw new NotFoundException("Unité organisationnelle cible introuvable.");
        }

        var prevOu = identity.OrganizationUnitId;
        var prevMgr = identity.ManagerIdentityId;
        identity.OrganizationUnitId = string.IsNullOrWhiteSpace(req.NewOrganizationUnitId) ? null : req.NewOrganizationUnitId;
        identity.ManagerIdentityId = string.IsNullOrWhiteSpace(req.NewManagerIdentityId) ? null : req.NewManagerIdentityId;
        identity.UpdatedAt = _clock.UtcNow;

        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Action = "Mover",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = $"Mobilité interne : OU {prevOu ?? "-"} -> {identity.OrganizationUnitId ?? "-"}, Manager {prevMgr ?? "-"} -> {identity.ManagerIdentityId ?? "-"}. {req.Reason}".Trim(),
            CreatedAt = _clock.UtcNow
        });
        _audit.Record(orgId, "IDENTITY_MOVED", "Identity", identity.Id, $"Mobilité JML exécutée sur {identity.Identifier}.");
        await _db.SaveChangesAsync(ct);
        return identity;
    }

    public async Task<Identity> OffboardIdentityAsync(string id, OffboardIdentityRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var identity = await _db.Identities.FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Identité introuvable.");

        await using var tx = await _db.BeginTransactionAsync(ct);
        var now = _clock.UtcNow;
        identity.Status = "Revoked";
        identity.UpdatedAt = now;

        var entitlements = await _db.IdentityEntitlements.Where(e => e.OrganizationId == orgId && e.IdentityId == id && e.Status == "Active").ToListAsync(ct);
        foreach (var e in entitlements) e.Status = "Revoked";

        var grants = await _db.PhysicalAccessGrants.Where(g => g.OrganizationId == orgId && g.IdentityId == id && g.Status == "Active").ToListAsync(ct);
        foreach (var g in grants) g.Status = "Revoked";

        var accounts = await _db.Accounts.Where(a => a.OrganizationId == orgId && a.IdentityId == id).ToListAsync(ct);
        foreach (var acc in accounts)
        {
            acc.Status = req.MarkAccountsOrphaned ? "Orphaned" : "Disabled";
            acc.IsOrphaned = req.MarkAccountsOrphaned;
            acc.UpdatedAt = now;
        }

        var linkedUsers = await _db.Users.Where(u => u.OrganizationId == orgId && u.IdentityId == id).ToListAsync(ct);
        var userIds = linkedUsers.Select(u => u.Id).ToList();
        foreach (var u in linkedUsers) u.Active = false;

        if (userIds.Count > 0)
        {
            var sessions = await _db.AuthSessions.Where(s => s.OrganizationId == orgId && userIds.Contains(s.UserId) && s.RevokedAt == null).ToListAsync(ct);
            foreach (var s in sessions) s.RevokedAt = now;
            var tokens = await _db.RefreshTokens.Where(t => t.OrganizationId == orgId && userIds.Contains(t.UserId) && t.RevokedAt == null).ToListAsync(ct);
            foreach (var t in tokens) t.RevokedAt = now;
        }

        _db.IdentityHistoryEntries.Add(new IdentityHistoryEntry
        {
            Id = $"idh-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Action = "Leaver",
            ActorId = _tenant.UserId ?? "system",
            ActorName = _tenant.ActorName ?? "System",
            Details = $"Offboarding JML complet ({entitlements.Count} entitlements, {grants.Count} accès physiques, {accounts.Count} comptes révoqués). {req.Reason}".Trim(),
            CreatedAt = now
        });
        _audit.Record(orgId, "IDENTITY_OFFBOARDED", "Identity", identity.Id, $"Offboarding JML complet de {identity.Identifier}.");
        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return identity;
    }

    // --- DIRECTORY / ORGANIZATION UNITS ---
    public async Task<IReadOnlyList<OrganizationUnit>> ListOrganizationUnitsAsync(CancellationToken ct)
    {
        var orgId = RequireOrg();
        return await _db.OrganizationUnits.AsNoTracking()
            .Where(o => o.OrganizationId == orgId)
            .OrderBy(o => o.UnitType).ThenBy(o => o.Name)
            .ToListAsync(ct);
    }

    public async Task<OrganizationUnit> CreateOrganizationUnitAsync(CreateOrganizationUnitRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(req.Name))
            throw new BusinessRuleException("Code et nom de l'unité sont obligatoires.");

        if (await _db.OrganizationUnits.AnyAsync(o => o.OrganizationId == orgId && o.Code == code, ct))
            throw new ConflictException("Une unité organisationnelle avec ce code existe déjà.");

        if (!string.IsNullOrWhiteSpace(req.ParentUnitId))
        {
            var parentOk = await _db.OrganizationUnits.AnyAsync(o => o.OrganizationId == orgId && o.Id == req.ParentUnitId, ct);
            if (!parentOk) throw new NotFoundException("Unité parente introuvable dans cette organisation.");
        }

        var unit = new OrganizationUnit
        {
            Id = $"ou-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            ParentUnitId = string.IsNullOrWhiteSpace(req.ParentUnitId) ? null : req.ParentUnitId,
            Code = code,
            Name = req.Name.Trim(),
            UnitType = string.IsNullOrWhiteSpace(req.UnitType) ? "Department" : req.UnitType.Trim(),
            ManagerIdentityId = string.IsNullOrWhiteSpace(req.ManagerIdentityId) ? null : req.ManagerIdentityId,
            SiteId = string.IsNullOrWhiteSpace(req.SiteId) ? null : req.SiteId,
            Active = true,
            CreatedAt = _clock.UtcNow
        };
        _db.OrganizationUnits.Add(unit);
        _audit.Record(orgId, "OU_CREATED", "OrganizationUnit", unit.Id, $"Unité {unit.Code} ({unit.Name}) créée.");
        await _db.SaveChangesAsync(ct);
        return unit;
    }

    public async Task<OrganizationUnit> UpdateOrganizationUnitAsync(string id, UpdateOrganizationUnitRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var unit = await _db.OrganizationUnits.FirstOrDefaultAsync(o => o.Id == id && o.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Unité organisationnelle introuvable.");

        if (req.ParentUnitId == id)
            throw new BusinessRuleException("Une unité ne peut pas être son propre parent.");

        unit.ParentUnitId = string.IsNullOrWhiteSpace(req.ParentUnitId) ? null : req.ParentUnitId;
        unit.Name = req.Name.Trim();
        unit.UnitType = req.UnitType.Trim();
        unit.ManagerIdentityId = string.IsNullOrWhiteSpace(req.ManagerIdentityId) ? null : req.ManagerIdentityId;
        unit.SiteId = string.IsNullOrWhiteSpace(req.SiteId) ? null : req.SiteId;
        unit.Active = req.Active;

        _audit.Record(orgId, "OU_UPDATED", "OrganizationUnit", unit.Id, $"Unité {unit.Code} mise à jour.");
        await _db.SaveChangesAsync(ct);
        return unit;
    }

    // --- ACCOUNTS ---
    public async Task<IReadOnlyList<Account>> ListAccountsAsync(string? status, bool? orphanedOnly, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var q = _db.Accounts.AsNoTracking().Where(a => a.OrganizationId == orgId);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(a => a.Status == status);
        if (orphanedOnly == true) q = q.Where(a => a.IsOrphaned || a.IdentityId == null);
        return await q.OrderBy(a => a.Username).ToListAsync(ct);
    }

    public async Task<Account> CreateAccountAsync(CreateAccountRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var username = req.Username.Trim().ToLowerInvariant();
        if (string.IsNullOrWhiteSpace(username))
            throw new BusinessRuleException("Le nom de compte (username) est obligatoire.");

        if (await _db.Accounts.AnyAsync(a => a.OrganizationId == orgId && a.Username == username, ct))
            throw new ConflictException("Un compte avec cet identifiant existe déjà.");

        bool isOrphaned = string.IsNullOrWhiteSpace(req.IdentityId);
        if (!isOrphaned)
        {
            var idOk = await _db.Identities.AnyAsync(i => i.Id == req.IdentityId && i.OrganizationId == orgId, ct);
            if (!idOk) throw new NotFoundException("Identité introuvable dans cette organisation.");
        }

        var now = _clock.UtcNow;
        var account = new Account
        {
            Id = $"acc-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = isOrphaned ? null : req.IdentityId,
            Username = username,
            AccountType = string.IsNullOrWhiteSpace(req.AccountType) ? "Workforce" : req.AccountType.Trim(),
            Status = isOrphaned ? "Orphaned" : "Active",
            IsPrivileged = req.IsPrivileged,
            IsOrphaned = isOrphaned,
            ExpiresAt = req.ExpiresAt,
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Accounts.Add(account);

        if (!string.IsNullOrWhiteSpace(req.OrganizationUnitId) || !string.IsNullOrWhiteSpace(req.SiteId))
        {
            _db.AccountAssignments.Add(new AccountAssignment
            {
                Id = $"aas-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                AccountId = account.Id,
                OrganizationUnitId = string.IsNullOrWhiteSpace(req.OrganizationUnitId) ? null : req.OrganizationUnitId,
                SiteId = string.IsNullOrWhiteSpace(req.SiteId) ? null : req.SiteId,
                Title = req.Title.Trim(),
                AssignmentType = "Primary",
                Status = "Active",
                ValidFrom = now,
                ValidUntil = req.ExpiresAt
            });
        }

        _audit.Record(orgId, "ACCOUNT_CREATED", "Account", account.Id, $"Compte {account.Username} ({account.AccountType}) créé.");
        await _db.SaveChangesAsync(ct);
        return account;
    }

    public async Task<Account> TransitionAccountStatusAsync(string id, TransitionAccountStatusRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var account = await _db.Accounts.FirstOrDefaultAsync(a => a.Id == id && a.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Compte introuvable.");

        var allowed = new[] { "Active", "Suspended", "Locked", "Disabled", "Orphaned" };
        if (!allowed.Contains(req.Status))
            throw new BusinessRuleException("Statut de compte invalide.");

        var prev = account.Status;
        account.Status = req.Status;
        account.IsOrphaned = req.Status == "Orphaned" || account.IdentityId is null;
        account.UpdatedAt = _clock.UtcNow;

        if (!string.IsNullOrWhiteSpace(account.LegacyUserId))
        {
            var legacyUser = await _db.Users.FirstOrDefaultAsync(u => u.Id == account.LegacyUserId && u.OrganizationId == orgId, ct);
            if (legacyUser is not null)
                legacyUser.Active = req.Status == "Active";
        }

        _audit.Record(orgId, "ACCOUNT_STATUS_CHANGED", "Account", account.Id, $"Compte {account.Username} : {prev} -> {req.Status}. {req.Reason}".Trim());
        await _db.SaveChangesAsync(ct);
        return account;
    }
}
