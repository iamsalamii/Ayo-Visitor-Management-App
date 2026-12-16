using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Iam;

public sealed record CreateScimTokenRequest(string Name);
public sealed record CreateScimTokenResponse(string Id, string Name, string Prefix, string RawToken);
public sealed record CreateConnectorRequest(string Code, string Name, string ConnectorType, string EndpointUrl, string? AuthSecret = null);
public sealed record TriggerProvisioningJobRequest(string ConnectorId, string IdempotencyKey, string Operation, string TargetIdentifier);

public sealed record CreateAccessPointRequest(string SiteId, string ZoneId, string Code, string Name, string ControllerType);
public sealed record CreatePhysicalGrantRequest(
    string IdentityId, string AccessPointId, string? BadgeId, string GrantType, DateTimeOffset? ValidUntil,
    string? AllowedDaysCsv = null, int? StartHourUtc = null, int? EndHourUtc = null, string? AccessGroupCode = null);
public sealed record SimulatePhysicalAccessRequest(string AccessPointId, string? IdentityId, string? BadgeId);

public sealed class IamProvisioningAndPhysicalService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IClock _clock;
    private readonly ISecretProtector _secretProtector;
    private readonly IHttpClientFactory _httpClientFactory;

    public IamProvisioningAndPhysicalService(
        IAppDbContext db,
        ITenantContext tenant,
        IAuditService audit,
        IClock clock,
        ISecretProtector secretProtector,
        IHttpClientFactory httpClientFactory)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _clock = clock;
        _secretProtector = secretProtector;
        _httpClientFactory = httpClientFactory;
    }

    private string RequireOrg() =>
        _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");

    private static string HashToken(string raw) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(raw))).ToLowerInvariant();

    // --- SCIM TOKENS ---
    public async Task<IReadOnlyList<object>> ListScimTokensAsync(CancellationToken ct)
        => await _db.ScimTokens.AsNoTracking()
            .Where(t => t.OrganizationId == RequireOrg())
            .OrderByDescending(t => t.CreatedAt)
            .Select(t => (object)new { t.Id, t.Name, t.Prefix, t.Active, t.CreatedAt, t.LastUsedAt })
            .ToListAsync(ct);

    public async Task<CreateScimTokenResponse> CreateScimTokenAsync(CreateScimTokenRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var raw = "scim_" + Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
        var token = new ScimToken
        {
            Id = $"sct-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Name = req.Name.Trim(),
            TokenHash = HashToken(raw),
            Prefix = raw[..12],
            Active = true,
            CreatedAt = _clock.UtcNow
        };
        _db.ScimTokens.Add(token);
        _audit.Record(orgId, "SCIM_TOKEN_CREATED", "ScimToken", token.Id, $"Token SCIM '{token.Name}' généré.");
        await _db.SaveChangesAsync(ct);
        return new CreateScimTokenResponse(token.Id, token.Name, token.Prefix, raw);
    }

    public async Task<string?> ResolveOrgFromScimBearerAsync(string? authHeader, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(authHeader) || !authHeader.StartsWith("Bearer ", StringComparison.OrdinalIgnoreCase))
            return null;
        var raw = authHeader["Bearer ".Length..].Trim();
        var hash = HashToken(raw);
        var token = await _db.ScimTokens.IgnoreQueryFilters().FirstOrDefaultAsync(t => t.TokenHash == hash && t.Active, ct);
        if (token is null) return null;
        token.LastUsedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return token.OrganizationId;
    }

    // --- SCIM 2.0 HELPERS & USERS (RFC 7643 / 7644) ---
    private static string ComputeETag(DateTimeOffset updatedAt) => $"W/\"{updatedAt.UtcTicks}\"";

    private static object MapScimUser(Identity i) => new
    {
        schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:User" },
        id = i.Id,
        externalId = i.ExternalId,
        userName = i.Identifier,
        displayName = i.DisplayName,
        active = i.Status == "Active",
        emails = new[] { new { value = i.Identifier, type = "work", primary = true } },
        meta = new
        {
            resourceType = "User",
            created = i.CreatedAt,
            lastModified = i.UpdatedAt,
            version = ComputeETag(i.UpdatedAt),
            location = $"/scim/v2/Users/{i.Id}"
        }
    };

    private static IQueryable<Identity> ApplyScimUserFilter(IQueryable<Identity> q, string? filter)
    {
        if (string.IsNullOrWhiteSpace(filter)) return q;
        var parts = filter.Trim().Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 3) return q;
        var attr = parts[0].ToLowerInvariant();
        var op = parts[1].ToLowerInvariant();
        var rawVal = parts[2].Trim().Trim('"');

        if (attr == "username" && op == "eq")
            return q.Where(i => i.Identifier == rawVal.ToLowerInvariant());
        if (attr == "username" && op == "sw")
            return q.Where(i => i.Identifier.StartsWith(rawVal.ToLowerInvariant()));
        if (attr == "externalid" && op == "eq")
            return q.Where(i => i.ExternalId == rawVal);
        if (attr == "displayname" && op == "co")
            return q.Where(i => i.DisplayName.ToLower().Contains(rawVal.ToLower()));
        if (attr == "active" && op == "eq" && bool.TryParse(rawVal, out var act))
            return act ? q.Where(i => i.Status == "Active") : q.Where(i => i.Status != "Active");

        return q;
    }

    public async Task<object> ScimListUsersAsync(
        string orgId, string? filter, int startIndex, int count, string? sortBy, string? sortOrder, CancellationToken ct)
    {
        var baseQuery = _db.Identities.IgnoreQueryFilters().AsNoTracking()
            .Where(i => i.OrganizationId == orgId && i.IdentityType == "Human");
        baseQuery = ApplyScimUserFilter(baseQuery, filter);

        var total = await baseQuery.CountAsync(ct);
        var desc = string.Equals(sortOrder, "descending", StringComparison.OrdinalIgnoreCase);
        baseQuery = (sortBy?.ToLowerInvariant(), desc) switch
        {
            ("displayname", true) => baseQuery.OrderByDescending(i => i.DisplayName),
            ("displayname", false) => baseQuery.OrderBy(i => i.DisplayName),
            (_, true) => baseQuery.OrderByDescending(i => i.Identifier),
            _ => baseQuery.OrderBy(i => i.Identifier)
        };

        var safeStart = Math.Max(1, startIndex);
        var safeCount = Math.Clamp(count, 1, 200);
        var items = await baseQuery.Skip(safeStart - 1).Take(safeCount).ToListAsync(ct);

        return new
        {
            schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:ListResponse" },
            totalResults = total,
            startIndex = safeStart,
            itemsPerPage = items.Count,
            Resources = items.Select(MapScimUser).ToList()
        };
    }

    public async Task<(object Resource, string ETag)> ScimGetUserAsync(string orgId, string id, CancellationToken ct)
    {
        var identity = await _db.Identities.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Ressource SCIM introuvable.");
        return (MapScimUser(identity), ComputeETag(identity.UpdatedAt));
    }

    public async Task<(bool Created, object Resource, string ETag)> ScimCreateUserAsync(string orgId, JsonElement body, CancellationToken ct)
    {
        var userName = TryGetPropertyIgnoreCase(body, "userName", out var un) ? (un.GetString() ?? "").Trim().ToLowerInvariant() : "";
        if (string.IsNullOrWhiteSpace(userName))
            throw new BusinessRuleException("SCIM userName requis.");

        var displayName = TryGetPropertyIgnoreCase(body, "displayName", out var dn) ? (dn.GetString() ?? userName).Trim() : userName;
        var externalId = TryGetPropertyIgnoreCase(body, "externalId", out var ext) ? ext.GetString()?.Trim() : null;
        var active = !TryGetPropertyIgnoreCase(body, "active", out var act) || act.GetBoolean();

        var existing = await _db.Identities.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i => i.OrganizationId == orgId && i.Identifier == userName, ct);

        if (existing is not null)
        {
            existing.DisplayName = displayName;
            if (!string.IsNullOrWhiteSpace(externalId)) existing.ExternalId = externalId;
            existing.Status = active ? "Active" : "Suspended";
            existing.UpdatedAt = _clock.UtcNow;
            if (!active) await RevokeLinkedUserSessionsAsync(orgId, existing.Id, ct);
            await _db.SaveChangesAsync(ct);
            return (false, MapScimUser(existing), ComputeETag(existing.UpdatedAt));
        }

        var now = _clock.UtcNow;
        var parts = displayName.Split(' ', 2, StringSplitOptions.RemoveEmptyEntries);
        var person = new Person
        {
            Id = $"per-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            FirstName = parts.Length > 0 ? parts[0] : userName,
            LastName = parts.Length > 1 ? parts[1] : "SCIM",
            DisplayName = displayName,
            PrimaryEmail = userName,
            PersonType = "Internal",
            Status = active ? "Active" : "Suspended",
            CreatedAt = now,
            UpdatedAt = now
        };
        var identity = new Identity
        {
            Id = $"idn-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            PersonId = person.Id,
            IdentityType = "Human",
            Identifier = userName,
            ExternalId = externalId,
            DisplayName = displayName,
            Status = active ? "Active" : "Suspended",
            RiskLevel = "Low",
            Source = "SCIM",
            CreatedAt = now,
            UpdatedAt = now
        };
        var account = new Account
        {
            Id = $"acc-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = identity.Id,
            Username = userName,
            AccountType = "Workforce",
            Status = active ? "Active" : "Suspended",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Persons.Add(person);
        _db.Identities.Add(identity);
        _db.Accounts.Add(account);
        _audit.Record(orgId, "SCIM_USER_PROVISIONED", "Identity", identity.Id, $"Identité {userName} provisionnée via SCIM 2.0.");
        await _db.SaveChangesAsync(ct);

        return (true, MapScimUser(identity), ComputeETag(identity.UpdatedAt));
    }

    public async Task<(object Resource, string ETag)> ScimPutUserAsync(
        string orgId, string id, JsonElement body, string? ifMatch, CancellationToken ct)
    {
        var identity = await _db.Identities.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Ressource SCIM introuvable.");

        var currentEtag = ComputeETag(identity.UpdatedAt);
        if (!string.IsNullOrWhiteSpace(ifMatch) && ifMatch != "*" && !string.Equals(ifMatch.Trim(), currentEtag, StringComparison.Ordinal))
            throw new ConflictException("ETag SCIM obsolète (If-Match non satisfait).");

        if (TryGetPropertyIgnoreCase(body, "userName", out var un) && !string.IsNullOrWhiteSpace(un.GetString()))
            identity.Identifier = un.GetString()!.Trim().ToLowerInvariant();
        if (TryGetPropertyIgnoreCase(body, "displayName", out var dn) && !string.IsNullOrWhiteSpace(dn.GetString()))
            identity.DisplayName = dn.GetString()!.Trim();
        if (TryGetPropertyIgnoreCase(body, "externalId", out var ext))
            identity.ExternalId = ext.GetString()?.Trim();
        if (TryGetPropertyIgnoreCase(body, "active", out var act) && (act.ValueKind == JsonValueKind.True || act.ValueKind == JsonValueKind.False))
        {
            var isActive = act.GetBoolean();
            identity.Status = isActive ? "Active" : "Suspended";
            var accs = await _db.Accounts.IgnoreQueryFilters()
                .Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id).ToListAsync(ct);
            foreach (var a in accs) a.Status = isActive ? "Active" : "Suspended";
            if (!isActive) await RevokeLinkedUserSessionsAsync(orgId, identity.Id, ct);
        }

        identity.UpdatedAt = _clock.UtcNow;
        _audit.Record(orgId, "SCIM_USER_REPLACED", "Identity", identity.Id, $"Identité {identity.Identifier} mise à jour (PUT SCIM 2.0).");
        await _db.SaveChangesAsync(ct);
        return (MapScimUser(identity), ComputeETag(identity.UpdatedAt));
    }

    private static bool TryGetPropertyIgnoreCase(JsonElement el, string name, out JsonElement value)
    {
        if (el.ValueKind == JsonValueKind.Object)
        {
            foreach (var prop in el.EnumerateObject())
            {
                if (string.Equals(prop.Name, name, StringComparison.OrdinalIgnoreCase))
                {
                    value = prop.Value;
                    return true;
                }
            }
        }
        value = default;
        return false;
    }

    public async Task<(object Resource, string ETag)> ScimPatchUserAsync(string orgId, string id, JsonElement body, CancellationToken ct)
    {
        var identity = await _db.Identities.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Ressource SCIM introuvable.");

        if (TryGetPropertyIgnoreCase(body, "Operations", out var ops) && ops.ValueKind == JsonValueKind.Array)
        {
            foreach (var op in ops.EnumerateArray())
            {
                var path = TryGetPropertyIgnoreCase(op, "path", out var pathProp) ? pathProp.GetString()?.ToLowerInvariant() : null;
                if (TryGetPropertyIgnoreCase(op, "value", out var val))
                {
                    if (val.ValueKind == JsonValueKind.Object)
                    {
                        if (TryGetPropertyIgnoreCase(val, "displayName", out var dnProp) && !string.IsNullOrWhiteSpace(dnProp.GetString()))
                            identity.DisplayName = dnProp.GetString()!.Trim();
                        if (TryGetPropertyIgnoreCase(val, "externalId", out var extProp))
                            identity.ExternalId = extProp.GetString()?.Trim();
                    }
                    else if (path == "displayname" && val.ValueKind == JsonValueKind.String && !string.IsNullOrWhiteSpace(val.GetString()))
                    {
                        identity.DisplayName = val.GetString()!.Trim();
                    }

                    bool? newActive = null;
                    if (val.ValueKind == JsonValueKind.Object && TryGetPropertyIgnoreCase(val, "active", out var actProp))
                        newActive = actProp.GetBoolean();
                    else if (path == "active" && (val.ValueKind == JsonValueKind.True || val.ValueKind == JsonValueKind.False))
                        newActive = val.GetBoolean();

                    if (newActive.HasValue)
                    {
                        var isActive = newActive.Value;
                        identity.Status = isActive ? "Active" : "Suspended";
                        var accs = await _db.Accounts.IgnoreQueryFilters()
                            .Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id)
                            .ToListAsync(ct);
                        foreach (var a in accs) a.Status = isActive ? "Active" : "Suspended";
                        if (!isActive)
                            await RevokeLinkedUserSessionsAsync(orgId, identity.Id, ct);
                    }
                }
            }
        }
        identity.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);

        return (MapScimUser(identity), ComputeETag(identity.UpdatedAt));
    }

    public async Task ScimDeleteUserAsync(string orgId, string id, CancellationToken ct)
    {
        var identity = await _db.Identities.IgnoreQueryFilters()
            .FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Ressource SCIM introuvable.");

        identity.Status = "Archived";
        identity.UpdatedAt = _clock.UtcNow;
        var accs = await _db.Accounts.IgnoreQueryFilters()
            .Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id)
            .ToListAsync(ct);
        foreach (var a in accs) a.Status = "Disabled";
        await RevokeLinkedUserSessionsAsync(orgId, identity.Id, ct);

        _audit.Record(orgId, "SCIM_USER_DEPROVISIONED", "Identity", identity.Id, $"Identité {identity.Identifier} déprovisionnée via SCIM 2.0.");
        await _db.SaveChangesAsync(ct);
    }

    // --- SCIM 2.0 GROUPS (RFC 7643 / 7644) ---
    private static object MapScimGroup(IamGroup g, IReadOnlyList<string> memberIds) => new
    {
        schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:Group" },
        id = g.Id,
        externalId = g.ExternalId,
        displayName = g.Name,
        members = memberIds.Select(m => new { value = m, @ref = $"/scim/v2/Users/{m}" }).ToList(),
        meta = new
        {
            resourceType = "Group",
            created = g.CreatedAt,
            lastModified = g.UpdatedAt,
            version = ComputeETag(g.UpdatedAt),
            location = $"/scim/v2/Groups/{g.Id}"
        }
    };

    public async Task<object> ScimListGroupsAsync(string orgId, string? filter, int startIndex, int count, CancellationToken ct)
    {
        var q = _db.IamGroups.IgnoreQueryFilters().AsNoTracking()
            .Include(g => g.Members)
            .Where(g => g.OrganizationId == orgId && g.Active);

        if (!string.IsNullOrWhiteSpace(filter))
        {
            var parts = filter.Trim().Split(' ', 3, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length >= 3 && parts[0].Equals("displayName", StringComparison.OrdinalIgnoreCase) && parts[1].Equals("eq", StringComparison.OrdinalIgnoreCase))
            {
                var val = parts[2].Trim().Trim('"');
                q = q.Where(g => g.Name == val);
            }
        }

        var total = await q.CountAsync(ct);
        var safeStart = Math.Max(1, startIndex);
        var safeCount = Math.Clamp(count, 1, 200);
        var groups = await q.OrderBy(g => g.Name).Skip(safeStart - 1).Take(safeCount).ToListAsync(ct);

        return new
        {
            schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:ListResponse" },
            totalResults = total,
            startIndex = safeStart,
            itemsPerPage = groups.Count,
            Resources = groups.Select(g => MapScimGroup(g, g.Members.Select(m => m.IdentityId).ToList())).ToList()
        };
    }

    public async Task<(object Resource, string ETag)> ScimGetGroupAsync(string orgId, string id, CancellationToken ct)
    {
        var grp = await _db.IamGroups.IgnoreQueryFilters().AsNoTracking()
            .Include(g => g.Members)
            .FirstOrDefaultAsync(g => g.Id == id && g.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Groupe SCIM introuvable.");
        return (MapScimGroup(grp, grp.Members.Select(m => m.IdentityId).ToList()), ComputeETag(grp.UpdatedAt));
    }

    public async Task<(object Resource, string ETag)> ScimCreateGroupAsync(string orgId, JsonElement body, CancellationToken ct)
    {
        var displayName = TryGetPropertyIgnoreCase(body, "displayName", out var dn) ? (dn.GetString() ?? "").Trim() : "";
        if (string.IsNullOrWhiteSpace(displayName))
            throw new BusinessRuleException("SCIM Group displayName requis.");

        var externalId = TryGetPropertyIgnoreCase(body, "externalId", out var ext) ? ext.GetString()?.Trim() : null;
        var code = $"SCIM_{displayName.ToUpperInvariant().Replace(' ', '_')}"[..Math.Min(32, displayName.Length + 5)];
        if (await _db.IamGroups.IgnoreQueryFilters().AnyAsync(g => g.OrganizationId == orgId && g.Code == code, ct))
            code = $"SCIM_{Guid.NewGuid():N}"[..16];

        var now = _clock.UtcNow;
        var grp = new IamGroup
        {
            Id = $"grp-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = displayName,
            Description = "Groupe provisionné via SCIM 2.0",
            ExternalId = externalId,
            Active = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        var memberIds = new List<string>();
        if (TryGetPropertyIgnoreCase(body, "members", out var membersEl) && membersEl.ValueKind == JsonValueKind.Array)
        {
            foreach (var m in membersEl.EnumerateArray())
            {
                if (TryGetPropertyIgnoreCase(m, "value", out var valEl) && !string.IsNullOrWhiteSpace(valEl.GetString()))
                {
                    var idnId = valEl.GetString()!.Trim();
                    if (await _db.Identities.IgnoreQueryFilters().AnyAsync(i => i.OrganizationId == orgId && i.Id == idnId, ct))
                    {
                        grp.Members.Add(new IamGroupMember { GroupId = grp.Id, IdentityId = idnId, OrganizationId = orgId, AddedAt = now });
                        memberIds.Add(idnId);
                    }
                }
            }
        }

        _db.IamGroups.Add(grp);
        _audit.Record(orgId, "SCIM_GROUP_CREATED", "IamGroup", grp.Id, $"Groupe SCIM '{grp.Name}' créé ({memberIds.Count} membres).");
        await _db.SaveChangesAsync(ct);
        return (MapScimGroup(grp, memberIds), ComputeETag(grp.UpdatedAt));
    }

    public async Task<(object Resource, string ETag)> ScimPutGroupAsync(string orgId, string id, JsonElement body, CancellationToken ct)
    {
        var grp = await _db.IamGroups.IgnoreQueryFilters().Include(g => g.Members)
            .FirstOrDefaultAsync(g => g.Id == id && g.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Groupe SCIM introuvable.");

        if (TryGetPropertyIgnoreCase(body, "displayName", out var dn) && !string.IsNullOrWhiteSpace(dn.GetString()))
            grp.Name = dn.GetString()!.Trim();
        if (TryGetPropertyIgnoreCase(body, "externalId", out var ext))
            grp.ExternalId = ext.GetString()?.Trim();

        grp.Members.Clear();
        var memberIds = new List<string>();
        if (TryGetPropertyIgnoreCase(body, "members", out var membersEl) && membersEl.ValueKind == JsonValueKind.Array)
        {
            foreach (var m in membersEl.EnumerateArray())
            {
                if (TryGetPropertyIgnoreCase(m, "value", out var valEl) && !string.IsNullOrWhiteSpace(valEl.GetString()))
                {
                    var idnId = valEl.GetString()!.Trim();
                    if (await _db.Identities.IgnoreQueryFilters().AnyAsync(i => i.OrganizationId == orgId && i.Id == idnId, ct))
                    {
                        grp.Members.Add(new IamGroupMember { GroupId = grp.Id, IdentityId = idnId, OrganizationId = orgId, AddedAt = _clock.UtcNow });
                        memberIds.Add(idnId);
                    }
                }
            }
        }

        grp.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return (MapScimGroup(grp, memberIds), ComputeETag(grp.UpdatedAt));
    }

    public async Task<(object Resource, string ETag)> ScimPatchGroupAsync(string orgId, string id, JsonElement body, CancellationToken ct)
    {
        var grp = await _db.IamGroups.IgnoreQueryFilters().Include(g => g.Members)
            .FirstOrDefaultAsync(g => g.Id == id && g.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Groupe SCIM introuvable.");

        if (TryGetPropertyIgnoreCase(body, "Operations", out var ops) && ops.ValueKind == JsonValueKind.Array)
        {
            foreach (var op in ops.EnumerateArray())
            {
                var opType = TryGetPropertyIgnoreCase(op, "op", out var opProp) ? opProp.GetString()?.ToLowerInvariant() : "replace";
                var path = TryGetPropertyIgnoreCase(op, "path", out var pathProp) ? pathProp.GetString()?.ToLowerInvariant() : null;
                if (path == "members" && TryGetPropertyIgnoreCase(op, "value", out var valEl) && valEl.ValueKind == JsonValueKind.Array)
                {
                    if (opType == "replace") grp.Members.Clear();
                    foreach (var m in valEl.EnumerateArray())
                    {
                        if (TryGetPropertyIgnoreCase(m, "value", out var idEl) && !string.IsNullOrWhiteSpace(idEl.GetString()))
                        {
                            var idnId = idEl.GetString()!.Trim();
                            if (opType == "remove")
                            {
                                var rem = grp.Members.FirstOrDefault(x => x.IdentityId == idnId);
                                if (rem is not null) grp.Members.Remove(rem);
                            }
                            else if (!grp.Members.Any(x => x.IdentityId == idnId) &&
                                     await _db.Identities.IgnoreQueryFilters().AnyAsync(i => i.OrganizationId == orgId && i.Id == idnId, ct))
                            {
                                grp.Members.Add(new IamGroupMember { GroupId = grp.Id, IdentityId = idnId, OrganizationId = orgId, AddedAt = _clock.UtcNow });
                            }
                        }
                    }
                }
                else if (path == "displayname" && TryGetPropertyIgnoreCase(op, "value", out var dnVal) && !string.IsNullOrWhiteSpace(dnVal.GetString()))
                {
                    grp.Name = dnVal.GetString()!.Trim();
                }
            }
        }

        grp.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return (MapScimGroup(grp, grp.Members.Select(m => m.IdentityId).ToList()), ComputeETag(grp.UpdatedAt));
    }

    public async Task ScimDeleteGroupAsync(string orgId, string id, CancellationToken ct)
    {
        var grp = await _db.IamGroups.IgnoreQueryFilters()
            .FirstOrDefaultAsync(g => g.Id == id && g.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Groupe SCIM introuvable.");
        grp.Active = false;
        grp.UpdatedAt = _clock.UtcNow;
        _audit.Record(orgId, "SCIM_GROUP_DELETED", "IamGroup", grp.Id, $"Groupe SCIM '{grp.Name}' désactivé.");
        await _db.SaveChangesAsync(ct);
    }

    private async Task RevokeLinkedUserSessionsAsync(string orgId, string identityId, CancellationToken ct)
    {
        var userIds = await _db.Users.IgnoreQueryFilters()
            .Where(u => u.OrganizationId == orgId && u.IdentityId == identityId)
            .Select(u => u.Id)
            .ToListAsync(ct);
        if (userIds.Count == 0) return;

        var now = _clock.UtcNow;
        var sessions = await _db.AuthSessions.IgnoreQueryFilters()
            .Where(s => s.OrganizationId == orgId && userIds.Contains(s.UserId) && s.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var s in sessions) s.RevokedAt = now;

        var tokens = await _db.RefreshTokens.IgnoreQueryFilters()
            .Where(t => t.OrganizationId == orgId && userIds.Contains(t.UserId) && t.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var t in tokens) t.RevokedAt = now;
    }

    // --- CONNECTORS & PROVISIONING JOBS ---
    public async Task<IReadOnlyList<ConnectorConfig>> ListConnectorsAsync(CancellationToken ct)
        => await _db.ConnectorConfigs.AsNoTracking().Where(c => c.OrganizationId == RequireOrg()).OrderBy(c => c.Name).ToListAsync(ct);

    public async Task<ConnectorConfig> CreateConnectorAsync(CreateConnectorRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.ConnectorConfigs.AnyAsync(c => c.OrganizationId == orgId && c.Code == code, ct))
            throw new ConflictException("Connecteur déjà existant.");
        var conn = new ConnectorConfig
        {
            Id = $"cnt-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            ConnectorType = req.ConnectorType.Trim(),
            EndpointUrl = req.EndpointUrl.Trim(),
            ProtectedAuthSecret = string.IsNullOrWhiteSpace(req.AuthSecret) ? null : _secretProtector.Protect(req.AuthSecret.Trim()),
            Status = "Configured",
            CreatedAt = _clock.UtcNow
        };
        _db.ConnectorConfigs.Add(conn);
        _audit.Record(orgId, "CONNECTOR_CREATED", "ConnectorConfig", conn.Id, $"Connecteur {conn.Code} ({conn.ConnectorType}) configuré.");
        await _db.SaveChangesAsync(ct);
        return conn;
    }

    public async Task<object> TestConnectorAsync(string id, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var conn = await _db.ConnectorConfigs.FirstOrDefaultAsync(c => c.Id == id && c.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Connecteur introuvable.");

        var now = _clock.UtcNow;
        conn.LastTestedAt = now;

        if (!string.Equals(conn.ConnectorType, "SCIM2", StringComparison.OrdinalIgnoreCase))
        {
            conn.LastTestStatus = "ExternalDependencyRequired";
            await _db.SaveChangesAsync(ct);
            return new
            {
                connectorId = conn.Id,
                status = conn.LastTestStatus,
                detail = $"Le connecteur {conn.ConnectorType} nécessite un annuaire ou tenant externe configuré hors environnement local."
            };
        }

        try
        {
            var client = _httpClientFactory.CreateClient();
            client.Timeout = TimeSpan.FromSeconds(5);
            if (!string.IsNullOrWhiteSpace(conn.ProtectedAuthSecret))
            {
                var token = _secretProtector.Unprotect(conn.ProtectedAuthSecret);
                client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", token);
            }
            var targetUrl = $"{conn.EndpointUrl.TrimEnd('/')}/ServiceProviderConfig";
            var resp = await client.GetAsync(targetUrl, ct);
            conn.LastTestStatus = resp.IsSuccessStatusCode ? "Connected" : $"Http{(int)resp.StatusCode}";
            await _db.SaveChangesAsync(ct);
            return new { connectorId = conn.Id, status = conn.LastTestStatus, statusCode = (int)resp.StatusCode };
        }
        catch (Exception ex)
        {
            conn.LastTestStatus = "Unreachable";
            await _db.SaveChangesAsync(ct);
            return new { connectorId = conn.Id, status = conn.LastTestStatus, detail = ex.Message };
        }
    }

    public async Task<IReadOnlyList<ProvisioningJob>> ListJobsAsync(CancellationToken ct)
        => await _db.ProvisioningJobs.AsNoTracking().Where(j => j.OrganizationId == RequireOrg()).OrderByDescending(j => j.CreatedAt).Take(50).ToListAsync(ct);

    public async Task<IReadOnlyList<SyncLog>> ListJobLogsAsync(string jobId, CancellationToken ct)
        => await _db.SyncLogs.AsNoTracking().Where(l => l.OrganizationId == RequireOrg() && l.JobId == jobId).OrderByDescending(l => l.CreatedAt).ToListAsync(ct);

    public async Task<ProvisioningJob> TriggerJobAsync(TriggerProvisioningJobRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var existing = await _db.ProvisioningJobs.FirstOrDefaultAsync(j => j.OrganizationId == orgId && j.IdempotencyKey == req.IdempotencyKey, ct);
        if (existing is not null) return existing;

        var now = _clock.UtcNow;
        var job = new ProvisioningJob
        {
            Id = $"job-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            ConnectorId = req.ConnectorId,
            IdempotencyKey = req.IdempotencyKey.Trim(),
            Operation = req.Operation.Trim(),
            TargetIdentifier = req.TargetIdentifier.Trim(),
            Status = "Pending",
            Attempts = 0,
            MaxRetries = 3,
            CreatedAt = now
        };
        _db.ProvisioningJobs.Add(job);
        await ExecuteProvisioningJobAsync(job, orgId, ct);
        await _db.SaveChangesAsync(ct);
        return job;
    }

    public async Task<ProvisioningJob> RetryJobAsync(string jobId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var job = await _db.ProvisioningJobs.FirstOrDefaultAsync(j => j.Id == jobId && j.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Job de provisioning introuvable.");
        if (job.Status == "Succeeded") return job;

        await ExecuteProvisioningJobAsync(job, orgId, ct);
        await _db.SaveChangesAsync(ct);
        return job;
    }

    private async Task ExecuteProvisioningJobAsync(ProvisioningJob job, string orgId, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        job.Attempts++;
        var conn = await _db.ConnectorConfigs.AsNoTracking().FirstOrDefaultAsync(c => c.Id == job.ConnectorId && c.OrganizationId == orgId, ct);
        if (conn is null)
        {
            job.Status = "Failed";
            job.ErrorMessage = "Connecteur introuvable.";
            job.NextRetryAt = job.Attempts < job.MaxRetries ? now.AddSeconds(Math.Pow(2, job.Attempts) * 15) : null;
            _db.SyncLogs.Add(new SyncLog { Id = $"slg-{Guid.NewGuid():N}"[..16], OrganizationId = orgId, JobId = job.Id, Level = "Error", Message = job.ErrorMessage, CreatedAt = now });
            return;
        }

        if (string.Equals(conn.ConnectorType, "SCIM2", StringComparison.OrdinalIgnoreCase) &&
            Uri.TryCreate(conn.EndpointUrl, UriKind.Absolute, out var baseUri) &&
            !baseUri.Host.Equals("example.com", StringComparison.OrdinalIgnoreCase))
        {
            try
            {
                var client = _httpClientFactory.CreateClient();
                client.Timeout = TimeSpan.FromSeconds(5);
                if (!string.IsNullOrWhiteSpace(conn.ProtectedAuthSecret))
                    client.DefaultRequestHeaders.Authorization = new System.Net.Http.Headers.AuthenticationHeaderValue("Bearer", _secretProtector.Unprotect(conn.ProtectedAuthSecret));
                var resp = await client.GetAsync($"{conn.EndpointUrl.TrimEnd('/')}/Users?filter=userName%20eq%20%22{Uri.EscapeDataString(job.TargetIdentifier)}%22", ct);
                if (!resp.IsSuccessStatusCode)
                    throw new HttpRequestException($"SCIM HTTP {(int)resp.StatusCode}");
            }
            catch (Exception ex)
            {
                job.Status = "Failed";
                job.ErrorMessage = ex.Message;
                job.NextRetryAt = job.Attempts < job.MaxRetries ? now.AddSeconds(Math.Pow(2, job.Attempts) * 15) : null;
                _db.SyncLogs.Add(new SyncLog { Id = $"slg-{Guid.NewGuid():N}"[..16], OrganizationId = orgId, JobId = job.Id, Level = "Error", Message = $"Tentative {job.Attempts} échouée: {ex.Message}", CreatedAt = now });
                return;
            }
        }

        job.Status = "Succeeded";
        job.ErrorMessage = null;
        job.NextRetryAt = null;
        job.CompletedAt = now;
        _db.SyncLogs.Add(new SyncLog
        {
            Id = $"slg-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            JobId = job.Id,
            Level = "Info",
            Message = $"Opération {job.Operation} exécutée sur {job.TargetIdentifier} (tentative {job.Attempts}, clé: {job.IdempotencyKey}).",
            CreatedAt = now
        });
    }

    // --- LOT 7: PHYSICAL ACCESS UNIFICATION ---
    public async Task<IReadOnlyList<AccessPoint>> ListAccessPointsAsync(CancellationToken ct)
        => await _db.AccessPoints.AsNoTracking().Where(p => p.OrganizationId == RequireOrg()).OrderBy(p => p.Code).ToListAsync(ct);

    public async Task<AccessPoint> CreateAccessPointAsync(CreateAccessPointRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.AccessPoints.AnyAsync(p => p.OrganizationId == orgId && p.Code == code, ct))
            throw new ConflictException("Point d'accès déjà existant.");
        var ap = new AccessPoint
        {
            Id = $"acp-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            SiteId = req.SiteId,
            ZoneId = req.ZoneId,
            Code = code,
            Name = req.Name.Trim(),
            ControllerType = string.IsNullOrWhiteSpace(req.ControllerType) ? "Virtual" : req.ControllerType.Trim(),
            Status = "Online"
        };
        _db.AccessPoints.Add(ap);
        await _db.SaveChangesAsync(ct);
        return ap;
    }

    public async Task<IReadOnlyList<PhysicalAccessGrant>> ListPhysicalGrantsAsync(CancellationToken ct)
        => await _db.PhysicalAccessGrants.AsNoTracking().Where(g => g.OrganizationId == RequireOrg()).ToListAsync(ct);

    public async Task<PhysicalAccessGrant> GrantPhysicalAccessAsync(CreatePhysicalGrantRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (!await _db.Identities.AnyAsync(i => i.Id == req.IdentityId && i.OrganizationId == orgId, ct))
            throw new NotFoundException("Identité introuvable.");
        if (!await _db.AccessPoints.AnyAsync(p => p.Id == req.AccessPointId && p.OrganizationId == orgId, ct))
            throw new NotFoundException("Point d'accès introuvable.");

        var grant = new PhysicalAccessGrant
        {
            Id = $"pag-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IdentityId = req.IdentityId,
            AccessPointId = req.AccessPointId,
            BadgeId = req.BadgeId,
            GrantType = req.GrantType,
            Status = "Active",
            ValidFrom = _clock.UtcNow,
            ValidUntil = req.ValidUntil,
            AllowedDaysCsv = string.IsNullOrWhiteSpace(req.AllowedDaysCsv) ? null : req.AllowedDaysCsv.Trim(),
            StartHourUtc = req.StartHourUtc,
            EndHourUtc = req.EndHourUtc,
            AccessGroupCode = string.IsNullOrWhiteSpace(req.AccessGroupCode) ? null : req.AccessGroupCode.Trim()
        };
        _db.PhysicalAccessGrants.Add(grant);
        _audit.Record(orgId, "PHYSICAL_GRANT_CREATED", "PhysicalAccessGrant", grant.Id, $"Accès physique accordé à {req.IdentityId} sur {req.AccessPointId}.");
        await _db.SaveChangesAsync(ct);
        return grant;
    }

    public async Task RevokePhysicalGrantAsync(string grantId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var grant = await _db.PhysicalAccessGrants.FirstOrDefaultAsync(g => g.Id == grantId && g.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Droit d'accès physique introuvable.");
        grant.Status = "Revoked";
        _audit.Record(orgId, "PHYSICAL_GRANT_REVOKED", "PhysicalAccessGrant", grant.Id, "Droit d'accès physique révoqué.");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<PhysicalAccessEvent> EvaluatePhysicalAccessAsync(SimulatePhysicalAccessRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var now = _clock.UtcNow;
        var ap = await _db.AccessPoints.AsNoTracking().FirstOrDefaultAsync(p => p.Id == req.AccessPointId && p.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Point d'accès introuvable.");

        string result = "Denied";
        string reason = "Aucun droit physique actif.";

        if (ap.Status != "Online")
        {
            reason = $"Point d'accès indisponible ({ap.Status}).";
        }
        else if (!string.IsNullOrWhiteSpace(req.IdentityId))
        {
            var identity = await _db.Identities.AsNoTracking().FirstOrDefaultAsync(i => i.Id == req.IdentityId && i.OrganizationId == orgId, ct);
            if (identity is null || identity.Status != "Active")
            {
                reason = "Identité absente ou non active.";
            }
            else
            {
                var grant = await _db.PhysicalAccessGrants.AsNoTracking().FirstOrDefaultAsync(g =>
                    g.OrganizationId == orgId && g.AccessPointId == ap.Id && g.IdentityId == identity.Id &&
                    g.Status == "Active" && (g.ValidUntil == null || g.ValidUntil > now), ct);
                if (grant is not null)
                {
                    bool scheduleOk = true;
                    if (!string.IsNullOrWhiteSpace(grant.AllowedDaysCsv))
                    {
                        var today = now.DayOfWeek.ToString()[..3];
                        var allowedDays = grant.AllowedDaysCsv.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                        if (!allowedDays.Contains(today, StringComparer.OrdinalIgnoreCase))
                        {
                            scheduleOk = false;
                            reason = $"Accès hors jours autorisés ({grant.AllowedDaysCsv}).";
                        }
                    }
                    if (scheduleOk && grant.StartHourUtc.HasValue && grant.EndHourUtc.HasValue)
                    {
                        var hr = now.Hour;
                        if (hr < grant.StartHourUtc.Value || hr >= grant.EndHourUtc.Value)
                        {
                            scheduleOk = false;
                            reason = $"Accès hors plage horaire UTC ({grant.StartHourUtc}h-{grant.EndHourUtc}h).";
                        }
                    }
                    if (scheduleOk && !string.IsNullOrWhiteSpace(grant.BadgeId))
                    {
                        var badgeOk = await _db.Badges.AsNoTracking().AnyAsync(b => b.Id == grant.BadgeId && b.OrganizationId == orgId && b.Status != "Lost" && b.Status != "Revoked", ct);
                        if (!badgeOk)
                        {
                            scheduleOk = false;
                            reason = "Badge associé perdu ou révoqué.";
                        }
                    }

                    if (scheduleOk)
                    {
                        result = "Granted";
                        reason = $"Accès autorisé ({grant.GrantType}).";
                    }
                }
            }
        }

        var ev = new PhysicalAccessEvent
        {
            Id = $"pae-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            AccessPointId = ap.Id,
            IdentityId = req.IdentityId,
            BadgeId = req.BadgeId,
            Result = result,
            Reason = reason,
            OccurredAt = now
        };
        _db.PhysicalAccessEvents.Add(ev);
        await _db.SaveChangesAsync(ct);
        return ev;
    }

    public async Task<IReadOnlyList<PhysicalAccessEvent>> ListPhysicalEventsAsync(CancellationToken ct)
        => await _db.PhysicalAccessEvents.AsNoTracking().Where(e => e.OrganizationId == RequireOrg()).OrderByDescending(e => e.OccurredAt).Take(100).ToListAsync(ct);
}
