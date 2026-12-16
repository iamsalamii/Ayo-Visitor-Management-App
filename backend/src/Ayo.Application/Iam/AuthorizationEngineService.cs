using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Iam;

public sealed record CreateGroupRequest(string Code, string Name, string Description);
public sealed record AddGroupMemberRequest(string IdentityId);
public sealed record AssignRoleRequest(string RoleId, DateTimeOffset? ExpiresAt);
public sealed record CreateResourceRequest(string Code, string Name, string ResourceType, string Criticality);
public sealed record CreateActionRequest(string Code, string Name, string Description);
public sealed record CreatePolicyRequest(
    string Code, string Name, string Effect, int Priority,
    string ResourceCode, string ActionCode, string? RequiredRoleId,
    string? RequiredGroupCode, string? AllowedSiteId, string? MaxRiskLevel, bool RequireBusinessHours,
    string? RequiredAttributeKey = null, string? RequiredAttributeValue = null, bool RequireManagerOfTarget = false);

public sealed record EvaluateAccessRequest(
    string SubjectUserId, string ResourceCode, string ActionCode, string? SiteId, int? HourUtcOverride = null, string? TargetIdentityId = null);

public sealed record AuthorizationDecisionDto(
    bool Allowed, string Decision, string Reason, string? MatchedPolicyId, IReadOnlyList<string> EffectiveRoles);

public interface IAuthorizationEngine
{
    Task<bool> EvaluatePermissionAsync(string orgId, string userId, string[] anyOfPermissions, string? sessionId = null, CancellationToken ct = default);
    Task<IReadOnlyList<string>> GetEffectiveRoleIdsAsync(string orgId, string userId, CancellationToken ct = default);
    Task<AuthorizationDecisionDto> EvaluateAccessAsync(EvaluateAccessRequest req, bool persistLog, CancellationToken ct);
    Task<IamUserRole> AssignRoleToUserAsync(string userId, AssignRoleRequest req, CancellationToken ct);
}

public sealed class AuthorizationEngineService : IAuthorizationEngine
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IClock _clock;

    public AuthorizationEngineService(IAppDbContext db, ITenantContext tenant, IAuditService audit, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _clock = clock;
    }

    private string RequireOrg() =>
        _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");

    private static int RiskRank(string? risk) => risk switch
    {
        "Low" => 1,
        "Medium" => 2,
        "High" => 3,
        "Critical" => 4,
        _ => 1
    };

    private async Task<(User? User, Identity? Identity, List<string> RoleIds, List<string> GroupCodes, HashSet<string> Permissions)>
        LoadSubjectContextAsync(string orgId, string userId, CancellationToken ct)
    {
        var user = await _db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId, ct);

        if (user is null || !user.Active)
            return (user, null, new(), new(), new());

        var now = _clock.UtcNow;
        if (user.LockoutUntil.HasValue && user.LockoutUntil.Value > now)
            return (user, null, new(), new(), new());

        Identity? identity = null;
        if (!string.IsNullOrWhiteSpace(user.IdentityId))
        {
            identity = await _db.Identities.AsNoTracking()
                .FirstOrDefaultAsync(i => i.Id == user.IdentityId && i.OrganizationId == orgId, ct);
            if (identity is not null && identity.Status != "Active")
                return (user, identity, new(), new(), new());
        }

        var roleIds = new HashSet<string>(StringComparer.Ordinal) { user.RoleId };

        var extraRoles = await _db.IamUserRoles.AsNoTracking()
            .Where(ur => ur.OrganizationId == orgId && ur.UserId == user.Id && (ur.ExpiresAt == null || ur.ExpiresAt > now))
            .Select(ur => ur.RoleId)
            .ToListAsync(ct);
        foreach (var r in extraRoles) roleIds.Add(r);

        var groupCodes = new List<string>();
        if (identity is not null)
        {
            var groupIds = await _db.IamGroupMembers.AsNoTracking()
                .Where(gm => gm.OrganizationId == orgId && gm.IdentityId == identity.Id)
                .Select(gm => gm.GroupId)
                .ToListAsync(ct);

            if (groupIds.Count > 0)
            {
                groupCodes = await _db.IamGroups.AsNoTracking()
                    .Where(g => g.OrganizationId == orgId && g.Active && groupIds.Contains(g.Id))
                    .Select(g => g.Code)
                    .ToListAsync(ct);

                var groupRoleIds = await _db.IamGroupRoles.AsNoTracking()
                    .Where(gr => gr.OrganizationId == orgId && groupIds.Contains(gr.GroupId))
                    .Select(gr => gr.RoleId)
                    .ToListAsync(ct);
                foreach (var gr in groupRoleIds) roleIds.Add(gr);
            }
        }

        var perms = await _db.RolePermissions.AsNoTracking()
            .Where(rp => roleIds.Contains(rp.RoleId))
            .Select(rp => rp.PermissionKey)
            .ToListAsync(ct);

        return (user, identity, roleIds.ToList(), groupCodes, perms.ToHashSet(StringComparer.Ordinal));
    }

    public async Task<bool> EvaluatePermissionAsync(string orgId, string userId, string[] anyOfPermissions, string? sessionId = null, CancellationToken ct = default)
    {
        // SEC-11: Require a valid active AuthSession (sid) for every user JWT evaluation
        if (string.IsNullOrWhiteSpace(sessionId))
            return false;

        var now = _clock.UtcNow;
        var sessionValid = await _db.AuthSessions.AsNoTracking()
            .AnyAsync(s => s.Id == sessionId && s.OrganizationId == orgId && s.UserId == userId && s.RevokedAt == null && s.ExpiresAt > now, ct);
        if (!sessionValid) return false;

        var (user, _, _, _, perms) = await LoadSubjectContextAsync(orgId, userId, ct);
        if (user is null || !user.Active) return false;
        if (anyOfPermissions.Length == 0) return true;
        return anyOfPermissions.Any(perms.Contains);
    }

    public async Task<IReadOnlyList<string>> GetEffectiveRoleIdsAsync(string orgId, string userId, CancellationToken ct = default)
    {
        var (user, _, roleIds, _, _) = await LoadSubjectContextAsync(orgId, userId, ct);
        return user is null || !user.Active ? Array.Empty<string>() : roleIds;
    }

    public async Task<AuthorizationDecisionDto> EvaluateAccessAsync(EvaluateAccessRequest req, bool persistLog, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var (user, identity, roleIds, groupCodes, _) = await LoadSubjectContextAsync(orgId, req.SubjectUserId, ct);

        AuthorizationDecisionDto decision;
        if (user is null || !user.Active)
        {
            decision = new(false, "Deny", "Compte utilisateur introuvable ou désactivé.", null, Array.Empty<string>());
        }
        else if (identity is not null && identity.Status != "Active")
        {
            decision = new(false, "Deny", $"Identité liée non active ({identity.Status}).", null, roleIds);
        }
        else
        {
            var policies = await _db.AccessPolicies.AsNoTracking()
                .Where(p => p.OrganizationId == orgId && p.Active)
                .OrderBy(p => p.Priority)
                .ToListAsync(ct);

            var hourUtc = req.HourUtcOverride ?? _clock.UtcNow.Hour;
            var matchedAllows = new List<AccessPolicy>();
            AccessPolicy? matchedDeny = null;

            Dictionary<string, string>? subjectAttributes = null;
            if (identity is not null && policies.Any(p => !string.IsNullOrWhiteSpace(p.RequiredAttributeKey)))
            {
                subjectAttributes = await _db.IdentityAttributes.AsNoTracking()
                    .Where(a => a.OrganizationId == orgId && a.IdentityId == identity.Id)
                    .ToDictionaryAsync(a => a.Key, a => a.Value, StringComparer.OrdinalIgnoreCase, ct);
            }

            Identity? targetIdentity = null;
            OrganizationUnit? targetOu = null;
            if (!string.IsNullOrWhiteSpace(req.TargetIdentityId) && policies.Any(p => p.RequireManagerOfTarget))
            {
                targetIdentity = await _db.Identities.AsNoTracking()
                    .FirstOrDefaultAsync(i => i.OrganizationId == orgId && i.Id == req.TargetIdentityId, ct);
                if (targetIdentity?.OrganizationUnitId is not null)
                {
                    targetOu = await _db.OrganizationUnits.AsNoTracking()
                        .FirstOrDefaultAsync(u => u.OrganizationId == orgId && u.Id == targetIdentity.OrganizationUnitId, ct);
                }
            }

            foreach (var p in policies)
            {
                if (p.ResourceCode != "*" && !string.Equals(p.ResourceCode, req.ResourceCode, StringComparison.OrdinalIgnoreCase))
                    continue;
                if (p.ActionCode != "*" && !string.Equals(p.ActionCode, req.ActionCode, StringComparison.OrdinalIgnoreCase))
                    continue;
                if (!string.IsNullOrWhiteSpace(p.RequiredRoleId) && !roleIds.Contains(p.RequiredRoleId))
                    continue;
                if (!string.IsNullOrWhiteSpace(p.RequiredGroupCode) && !groupCodes.Contains(p.RequiredGroupCode, StringComparer.OrdinalIgnoreCase))
                    continue;
                if (!string.IsNullOrWhiteSpace(p.AllowedSiteId) && !string.Equals(p.AllowedSiteId, req.SiteId, StringComparison.Ordinal))
                    continue;
                if (!string.IsNullOrWhiteSpace(p.MaxRiskLevel) && RiskRank(identity?.RiskLevel) > RiskRank(p.MaxRiskLevel))
                    continue;
                if (p.RequireBusinessHours && (hourUtc < 7 || hourUtc >= 20))
                    continue;
                if (!string.IsNullOrWhiteSpace(p.RequiredAttributeKey))
                {
                    if (subjectAttributes is null || !subjectAttributes.TryGetValue(p.RequiredAttributeKey, out var attrVal))
                        continue;
                    if (!string.IsNullOrWhiteSpace(p.RequiredAttributeValue) && !string.Equals(attrVal, p.RequiredAttributeValue, StringComparison.OrdinalIgnoreCase))
                        continue;
                }
                if (p.RequireManagerOfTarget)
                {
                    if (identity is null || targetIdentity is null)
                        continue;
                    var isDirectManager = string.Equals(targetIdentity.ManagerIdentityId, identity.Id, StringComparison.Ordinal);
                    var isOuManager = targetOu is not null && string.Equals(targetOu.ManagerIdentityId, identity.Id, StringComparison.Ordinal);
                    if (!isDirectManager && !isOuManager)
                        continue;
                }

                if (string.Equals(p.Effect, "Deny", StringComparison.OrdinalIgnoreCase))
                {
                    matchedDeny = p;
                    break;
                }
                matchedAllows.Add(p);
            }

            if (matchedDeny is not null)
            {
                decision = new(false, "Deny", $"Refus explicite par la politique {matchedDeny.Code} ({matchedDeny.Name}).", matchedDeny.Id, roleIds);
            }
            else if (matchedAllows.Count > 0)
            {
                // If resource maps to a ConnectedApplication, require an active non-expired IdentityEntitlement
                var matchedApp = await _db.ConnectedApplications.AsNoTracking()
                    .FirstOrDefaultAsync(a => a.OrganizationId == orgId && a.ResourceCode == req.ResourceCode && a.Status == "Active", ct);
                if (matchedApp is not null)
                {
                    var now = _clock.UtcNow;
                    var hasEntitlement = identity is not null && await _db.IdentityEntitlements.AsNoTracking()
                        .AnyAsync(e => e.OrganizationId == orgId && e.IdentityId == identity.Id && e.ApplicationId == matchedApp.Id
                            && e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > now), ct);
                    if (!hasEntitlement)
                    {
                        decision = new(false, "Deny", $"Aucun entitlement actif pour l'application {matchedApp.Name} (accès absent ou révoqué).", null, roleIds);
                        goto RecordLog;
                    }
                }
                var first = matchedAllows[0];
                decision = new(true, "Allow", $"Autorisé par la politique {first.Code} ({first.Name}).", first.Id, roleIds);
            }
            else
            {
                decision = new(false, "Deny", "Refus par défaut (aucune politique Allow correspondante).", null, roleIds);
            }
        }

        RecordLog:
        if (persistLog)
        {
            _db.PolicyDecisionLogs.Add(new PolicyDecisionLog
            {
                Id = $"pdl-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                SubjectUserId = req.SubjectUserId,
                IdentityId = identity?.Id,
                ResourceCode = req.ResourceCode,
                ActionCode = req.ActionCode,
                Decision = decision.Decision,
                Reason = decision.Reason,
                MatchedPolicyId = decision.MatchedPolicyId,
                SiteId = req.SiteId,
                EvaluatedAt = _clock.UtcNow
            });
            await _db.SaveChangesAsync(ct);
        }

        return decision;
    }

    // --- GROUPS & MULTI-ROLES ---
    public async Task<IReadOnlyList<IamGroup>> ListGroupsAsync(CancellationToken ct)
    {
        var orgId = RequireOrg();
        return await _db.IamGroups.AsNoTracking()
            .Include(g => g.Members)
            .Include(g => g.GroupRoles)
            .Where(g => g.OrganizationId == orgId)
            .OrderBy(g => g.Name)
            .ToListAsync(ct);
    }

    public async Task<IamGroup> CreateGroupAsync(CreateGroupRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (string.IsNullOrWhiteSpace(code) || string.IsNullOrWhiteSpace(req.Name))
            throw new BusinessRuleException("Code et nom du groupe obligatoires.");

        if (await _db.IamGroups.AnyAsync(g => g.OrganizationId == orgId && g.Code == code, ct))
            throw new ConflictException("Un groupe avec ce code existe déjà.");

        var group = new IamGroup
        {
            Id = $"grp-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            Description = req.Description.Trim(),
            Active = true,
            CreatedAt = _clock.UtcNow
        };
        _db.IamGroups.Add(group);
        _audit.Record(orgId, "GROUP_CREATED", "IamGroup", group.Id, $"Groupe {group.Code} créé.");
        await _db.SaveChangesAsync(ct);
        return group;
    }

    public async Task AddGroupMemberAsync(string groupId, AddGroupMemberRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var groupOk = await _db.IamGroups.AnyAsync(g => g.Id == groupId && g.OrganizationId == orgId, ct);
        if (!groupOk) throw new NotFoundException("Groupe introuvable.");
        var idOk = await _db.Identities.AnyAsync(i => i.Id == req.IdentityId && i.OrganizationId == orgId, ct);
        if (!idOk) throw new NotFoundException("Identité introuvable.");

        if (!await _db.IamGroupMembers.AnyAsync(m => m.GroupId == groupId && m.IdentityId == req.IdentityId, ct))
        {
            _db.IamGroupMembers.Add(new IamGroupMember
            {
                GroupId = groupId,
                IdentityId = req.IdentityId,
                OrganizationId = orgId,
                AddedAt = _clock.UtcNow
            });
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task AssignRoleToGroupAsync(string groupId, string roleId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (!await _db.IamGroups.AnyAsync(g => g.Id == groupId && g.OrganizationId == orgId, ct))
            throw new NotFoundException("Groupe introuvable.");
        if (!await _db.Roles.AnyAsync(r => r.Id == roleId && r.OrganizationId == orgId, ct))
            throw new NotFoundException("Rôle introuvable.");

        if (!await _db.IamGroupRoles.AnyAsync(gr => gr.GroupId == groupId && gr.RoleId == roleId, ct))
        {
            _db.IamGroupRoles.Add(new IamGroupRole { GroupId = groupId, RoleId = roleId, OrganizationId = orgId });
            await _db.SaveChangesAsync(ct);
        }
    }

    public async Task<IamUserRole> AssignRoleToUserAsync(string userId, AssignRoleRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (!await _db.Users.AnyAsync(u => u.Id == userId && u.OrganizationId == orgId, ct))
            throw new NotFoundException("Utilisateur introuvable.");
        if (!await _db.Roles.AnyAsync(r => r.Id == req.RoleId && r.OrganizationId == orgId, ct))
            throw new NotFoundException("Rôle introuvable.");

        // P1: Enforce Role-based SoD constraints
        var currentRoles = await GetEffectiveRoleIdsAsync(orgId, userId, ct);
        if (currentRoles.Count > 0)
        {
            var roleConflict = await _db.SoDConstraints.AsNoTracking()
                .FirstOrDefaultAsync(s => s.OrganizationId == orgId && s.Active && s.RuleType == "Role" && s.Severity == "Blocking" &&
                    ((s.RoleAId == req.RoleId && s.RoleBId != null && currentRoles.Contains(s.RoleBId)) ||
                     (s.RoleBId == req.RoleId && s.RoleAId != null && currentRoles.Contains(s.RoleAId))), ct);
            if (roleConflict is not null)
                throw new ConflictException($"Conflit SoD de rôle bloquant ({roleConflict.Code} : {roleConflict.Name}).");
        }

        var assignment = new IamUserRole
        {
            Id = $"iur-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            UserId = userId,
            RoleId = req.RoleId,
            AssignedAt = _clock.UtcNow,
            ExpiresAt = req.ExpiresAt
        };
        _db.IamUserRoles.Add(assignment);
        _audit.Record(orgId, "USER_ROLE_ASSIGNED", "User", userId, $"Rôle {req.RoleId} attribué.");
        await _db.SaveChangesAsync(ct);
        return assignment;
    }

    // --- RESOURCES, ACTIONS & POLICIES ---
    public async Task<IReadOnlyList<ResourceDefinition>> ListResourcesAsync(CancellationToken ct)
        => await _db.ResourceDefinitions.AsNoTracking().Where(r => r.OrganizationId == RequireOrg()).OrderBy(r => r.Code).ToListAsync(ct);

    public async Task<ResourceDefinition> CreateResourceAsync(CreateResourceRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToLowerInvariant();
        if (await _db.ResourceDefinitions.AnyAsync(r => r.OrganizationId == orgId && r.Code == code, ct))
            throw new ConflictException("Ressource déjà existante.");
        var res = new ResourceDefinition
        {
            Id = $"res-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            ResourceType = req.ResourceType.Trim(),
            Criticality = req.Criticality.Trim()
        };
        _db.ResourceDefinitions.Add(res);
        await _db.SaveChangesAsync(ct);
        return res;
    }

    public async Task<IReadOnlyList<ActionDefinition>> ListActionsAsync(CancellationToken ct)
        => await _db.ActionDefinitions.AsNoTracking().Where(a => a.OrganizationId == RequireOrg()).OrderBy(a => a.Code).ToListAsync(ct);

    public async Task<ActionDefinition> CreateActionAsync(CreateActionRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToLowerInvariant();
        if (await _db.ActionDefinitions.AnyAsync(a => a.OrganizationId == orgId && a.Code == code, ct))
            throw new ConflictException("Action déjà existante.");
        var act = new ActionDefinition
        {
            Id = $"act-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            Description = req.Description.Trim()
        };
        _db.ActionDefinitions.Add(act);
        await _db.SaveChangesAsync(ct);
        return act;
    }

    public async Task<IReadOnlyList<AccessPolicy>> ListPoliciesAsync(CancellationToken ct)
        => await _db.AccessPolicies.AsNoTracking().Where(p => p.OrganizationId == RequireOrg()).OrderBy(p => p.Priority).ToListAsync(ct);

    public async Task<AccessPolicy> CreatePolicyAsync(CreatePolicyRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.AccessPolicies.AnyAsync(p => p.OrganizationId == orgId && p.Code == code, ct))
            throw new ConflictException("Une politique avec ce code existe déjà.");

        var now = _clock.UtcNow;
        var policy = new AccessPolicy
        {
            Id = $"pol-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            Effect = string.Equals(req.Effect, "Deny", StringComparison.OrdinalIgnoreCase) ? "Deny" : "Allow",
            Priority = req.Priority,
            ResourceCode = string.IsNullOrWhiteSpace(req.ResourceCode) ? "*" : req.ResourceCode.Trim().ToLowerInvariant(),
            ActionCode = string.IsNullOrWhiteSpace(req.ActionCode) ? "*" : req.ActionCode.Trim().ToLowerInvariant(),
            RequiredRoleId = string.IsNullOrWhiteSpace(req.RequiredRoleId) ? null : req.RequiredRoleId.Trim(),
            RequiredGroupCode = string.IsNullOrWhiteSpace(req.RequiredGroupCode) ? null : req.RequiredGroupCode.Trim().ToUpperInvariant(),
            AllowedSiteId = string.IsNullOrWhiteSpace(req.AllowedSiteId) ? null : req.AllowedSiteId.Trim(),
            MaxRiskLevel = string.IsNullOrWhiteSpace(req.MaxRiskLevel) ? null : req.MaxRiskLevel.Trim(),
            RequireBusinessHours = req.RequireBusinessHours,
            RequiredAttributeKey = string.IsNullOrWhiteSpace(req.RequiredAttributeKey) ? null : req.RequiredAttributeKey.Trim(),
            RequiredAttributeValue = string.IsNullOrWhiteSpace(req.RequiredAttributeValue) ? null : req.RequiredAttributeValue.Trim(),
            RequireManagerOfTarget = req.RequireManagerOfTarget,
            Version = 1,
            Active = true,
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.AccessPolicies.Add(policy);
        _audit.Record(orgId, "POLICY_CREATED", "AccessPolicy", policy.Id, $"Politique {policy.Code} ({policy.Effect}) créée.");
        await _db.SaveChangesAsync(ct);
        return policy;
    }

    public async Task<AccessPolicy> TogglePolicyAsync(string id, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var policy = await _db.AccessPolicies.FirstOrDefaultAsync(p => p.Id == id && p.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Politique introuvable.");
        policy.Active = !policy.Active;
        policy.Version++;
        policy.UpdatedAt = _clock.UtcNow;
        await _db.SaveChangesAsync(ct);
        return policy;
    }

    public async Task<IReadOnlyList<PolicyDecisionLog>> ListDecisionLogsAsync(CancellationToken ct)
        => await _db.PolicyDecisionLogs.AsNoTracking()
            .Where(l => l.OrganizationId == RequireOrg())
            .OrderByDescending(l => l.EvaluatedAt)
            .Take(100)
            .ToListAsync(ct);
}
