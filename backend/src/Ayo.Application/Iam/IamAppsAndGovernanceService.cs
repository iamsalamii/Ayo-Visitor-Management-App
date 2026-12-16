using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Iam;

public sealed record CreateApplicationRequest(string Code, string Name, string AppType, string Criticality, string? OwnerIdentityId);
public sealed record CreateEntitlementRequest(string Code, string Name, string Description, bool IsPrivileged, bool RequiresApproval);
public sealed record CreateSoDConstraintRequest(
    string Code, string Name, string EntitlementAId, string EntitlementBId, string Severity,
    string RuleType = "Entitlement", string? RoleAId = null, string? RoleBId = null, bool AllowException = false);
public sealed record CreateAccessRequestDto(
    string TargetIdentityId, string ApplicationId, string EntitlementId, string Justification, DateTimeOffset? ExpiresAt,
    string RequestType = "ApplicationEntitlement", string? RequestedRoleId = null, string? RequestedPermissionKey = null, bool IsTemporary = false);
public sealed record DecideAccessRequestDto(string Decision, string? Comment, bool OverrideSoDWarning = false);
public sealed record CreateCertificationCampaignDto(string Name, DateTimeOffset DueDate);
public sealed record DecideReviewItemDto(string Decision);
public sealed record CreateApprovalDelegationDto(string DelegateUserId, string Reason, DateTimeOffset StartsAt, DateTimeOffset EndsAt);

public sealed class IamAppsAndGovernanceService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IClock _clock;
    private readonly IAuthorizationEngine _authz;

    public IamAppsAndGovernanceService(IAppDbContext db, ITenantContext tenant, IAuditService audit, IClock clock, IAuthorizationEngine authz)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _clock = clock;
        _authz = authz;
    }

    private string RequireOrg() =>
        _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");

    // --- LOT 4: APPLICATIONS & ENTITLEMENTS ---
    public async Task<IReadOnlyList<ConnectedApplication>> ListApplicationsAsync(CancellationToken ct)
    {
        var orgId = RequireOrg();
        return await _db.ConnectedApplications.AsNoTracking()
            .Include(a => a.Entitlements)
            .Where(a => a.OrganizationId == orgId)
            .OrderBy(a => a.Name)
            .ToListAsync(ct);
    }

    public async Task<ConnectedApplication> CreateApplicationAsync(CreateApplicationRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.ConnectedApplications.AnyAsync(a => a.OrganizationId == orgId && a.Code == code, ct))
            throw new ConflictException("Une application avec ce code existe déjà.");

        var resCode = $"app:{code.ToLowerInvariant()}";
        var app = new ConnectedApplication
        {
            Id = $"app-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            AppType = string.IsNullOrWhiteSpace(req.AppType) ? "Internal" : req.AppType.Trim(),
            Criticality = string.IsNullOrWhiteSpace(req.Criticality) ? "Medium" : req.Criticality.Trim(),
            OwnerIdentityId = string.IsNullOrWhiteSpace(req.OwnerIdentityId) ? null : req.OwnerIdentityId,
            ResourceCode = resCode,
            Status = "Active",
            CreatedAt = _clock.UtcNow
        };
        _db.ConnectedApplications.Add(app);

        if (!await _db.ResourceDefinitions.AnyAsync(r => r.OrganizationId == orgId && r.Code == resCode, ct))
        {
            _db.ResourceDefinitions.Add(new ResourceDefinition
            {
                Id = $"res-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                Code = resCode,
                Name = app.Name,
                ResourceType = "Application",
                Criticality = app.Criticality
            });
        }

        _audit.Record(orgId, "APP_CREATED", "ConnectedApplication", app.Id, $"Application {app.Name} ({app.Code}) ajoutée.");
        await _db.SaveChangesAsync(ct);
        return app;
    }

    public async Task<ApplicationEntitlement> AddEntitlementAsync(string appId, CreateEntitlementRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var app = await _db.ConnectedApplications.FirstOrDefaultAsync(a => a.Id == appId && a.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Application introuvable.");

        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.ApplicationEntitlements.AnyAsync(e => e.OrganizationId == orgId && e.ApplicationId == app.Id && e.Code == code, ct))
            throw new ConflictException("Cet entitlement existe déjà pour cette application.");

        var ent = new ApplicationEntitlement
        {
            Id = $"ent-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            ApplicationId = app.Id,
            Code = code,
            Name = req.Name.Trim(),
            Description = req.Description.Trim(),
            IsPrivileged = req.IsPrivileged,
            RequiresApproval = req.RequiresApproval
        };
        _db.ApplicationEntitlements.Add(ent);
        await _db.SaveChangesAsync(ct);
        return ent;
    }

    public async Task<IReadOnlyList<IdentityEntitlement>> ListIdentityEntitlementsAsync(string? identityId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var q = _db.IdentityEntitlements.AsNoTracking().Where(e => e.OrganizationId == orgId);
        if (!string.IsNullOrWhiteSpace(identityId)) q = q.Where(e => e.IdentityId == identityId);
        return await q.OrderByDescending(e => e.GrantedAt).ToListAsync(ct);
    }

    private async Task EnsureNoBlockingSoDAsync(string orgId, string identityId, string targetEntitlementId, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        var heldIds = await _db.IdentityEntitlements.AsNoTracking()
            .Where(e => e.OrganizationId == orgId && e.IdentityId == identityId && e.Status == "Active" && (e.ExpiresAt == null || e.ExpiresAt > now))
            .Select(e => e.EntitlementId)
            .ToListAsync(ct);

        if (heldIds.Count == 0) return;

        var conflict = await _db.SoDConstraints.AsNoTracking()
            .FirstOrDefaultAsync(s => s.OrganizationId == orgId && s.Active && s.Severity == "Blocking" &&
                ((s.EntitlementAId == targetEntitlementId && heldIds.Contains(s.EntitlementBId)) ||
                 (s.EntitlementBId == targetEntitlementId && heldIds.Contains(s.EntitlementAId))), ct);

        if (conflict is not null)
            throw new ConflictException($"Conflit SoD bloquant détecté ({conflict.Code} : {conflict.Name}).");
    }

    // --- LOT 5: SOD, ACCESS REQUESTS & CERTIFICATION ---
    public async Task<IReadOnlyList<SoDConstraint>> ListSoDConstraintsAsync(CancellationToken ct)
        => await _db.SoDConstraints.AsNoTracking().Where(s => s.OrganizationId == RequireOrg()).ToListAsync(ct);

    public async Task<SoDConstraint> CreateSoDConstraintAsync(CreateSoDConstraintRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var isRoleRule = string.Equals(req.RuleType, "Role", StringComparison.OrdinalIgnoreCase);
        if (isRoleRule)
        {
            if (string.IsNullOrWhiteSpace(req.RoleAId) || string.IsNullOrWhiteSpace(req.RoleBId) || req.RoleAId == req.RoleBId)
                throw new BusinessRuleException("Deux rôles distincts sont requis pour une règle SoD de rôles.");
        }
        else if (string.IsNullOrWhiteSpace(req.EntitlementAId) || string.IsNullOrWhiteSpace(req.EntitlementBId) || req.EntitlementAId == req.EntitlementBId)
        {
            throw new BusinessRuleException("Deux entitlements distincts sont requis pour une règle SoD.");
        }

        var code = req.Code.Trim().ToUpperInvariant();
        if (await _db.SoDConstraints.AnyAsync(s => s.OrganizationId == orgId && s.Code == code, ct))
            throw new ConflictException("Règle SoD déjà existante.");

        var sod = new SoDConstraint
        {
            Id = $"sod-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = code,
            Name = req.Name.Trim(),
            EntitlementAId = req.EntitlementAId,
            EntitlementBId = req.EntitlementBId,
            Severity = string.Equals(req.Severity, "Warning", StringComparison.OrdinalIgnoreCase) ? "Warning" : "Blocking",
            RuleType = string.Equals(req.RuleType, "Role", StringComparison.OrdinalIgnoreCase) ? "Role" : "Entitlement",
            RoleAId = string.IsNullOrWhiteSpace(req.RoleAId) ? null : req.RoleAId.Trim(),
            RoleBId = string.IsNullOrWhiteSpace(req.RoleBId) ? null : req.RoleBId.Trim(),
            AllowException = req.AllowException,
            Active = true
        };
        _db.SoDConstraints.Add(sod);
        await _db.SaveChangesAsync(ct);
        return sod;
    }

    public async Task<IReadOnlyList<AccessRequest>> ListAccessRequestsAsync(CancellationToken ct)
        => await _db.AccessRequests.AsNoTracking()
            .Include(r => r.Steps)
            .Where(r => r.OrganizationId == RequireOrg())
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(ct);

    public async Task<AccessRequest> CreateAccessRequestAsync(CreateAccessRequestDto req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        if (!await _db.Identities.AnyAsync(i => i.Id == req.TargetIdentityId && i.OrganizationId == orgId, ct))
            throw new NotFoundException("Identité cible introuvable.");
        var app = await _db.ConnectedApplications.FirstOrDefaultAsync(a => a.Id == req.ApplicationId && a.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Application introuvable.");
        var ent = await _db.ApplicationEntitlements.FirstOrDefaultAsync(e => e.Id == req.EntitlementId && e.ApplicationId == app.Id && e.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Entitlement introuvable.");

        await EnsureNoBlockingSoDAsync(orgId, req.TargetIdentityId, ent.Id, ct);

        bool twoSteps = ent.IsPrivileged || app.Criticality is "High" or "Critical";
        var now = _clock.UtcNow;
        var ar = new AccessRequest
        {
            Id = $"arq-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            RequesterIdentityId = _tenant.UserId ?? "system",
            TargetIdentityId = req.TargetIdentityId,
            ApplicationId = app.Id,
            EntitlementId = ent.Id,
            Justification = req.Justification.Trim(),
            RequestType = string.IsNullOrWhiteSpace(req.RequestType) ? "ApplicationEntitlement" : req.RequestType.Trim(),
            RequestedRoleId = string.IsNullOrWhiteSpace(req.RequestedRoleId) ? null : req.RequestedRoleId.Trim(),
            RequestedPermissionKey = string.IsNullOrWhiteSpace(req.RequestedPermissionKey) ? null : req.RequestedPermissionKey.Trim(),
            IsTemporary = req.IsTemporary || req.ExpiresAt.HasValue,
            Status = "Pending",
            CurrentStep = 1,
            TotalSteps = twoSteps ? 2 : 1,
            ExpiresAt = req.ExpiresAt,
            CreatedAt = now
        };
        ar.Steps.Add(new AccessApprovalStep
        {
            Id = $"ast-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            AccessRequestId = ar.Id,
            StepOrder = 1,
            ApproverRoleId = RoleIds.OrgAdmin,
            Decision = "Pending"
        });
        if (twoSteps)
        {
            ar.Steps.Add(new AccessApprovalStep
            {
                Id = $"ast-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                AccessRequestId = ar.Id,
                StepOrder = 2,
                ApproverRoleId = RoleIds.SecurityOfficer,
                Decision = "Pending"
            });
        }

        _db.AccessRequests.Add(ar);
        _audit.Record(orgId, "ACCESS_REQUEST_CREATED", "AccessRequest", ar.Id, $"Demande d'accès {app.Name}/{ent.Name} créée.");
        await _db.SaveChangesAsync(ct);
        return ar;
    }

    public async Task<AccessRequest> DecideAccessRequestAsync(string id, DecideAccessRequestDto req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var ar = await _db.AccessRequests.Include(r => r.Steps)
            .FirstOrDefaultAsync(r => r.Id == id && r.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Demande d'accès introuvable.");

        if (ar.Status != "Pending")
            throw new ConflictException("Cette demande d'accès a déjà été clôturée.");

        var step = ar.Steps.OrderBy(s => s.StepOrder).FirstOrDefault(s => s.StepOrder == ar.CurrentStep && s.Decision == "Pending")
            ?? throw new ConflictException("Aucune étape d'approbation en attente.");

        // SEC-07 + Lot E: Enforce ApproverRoleId (or active ApprovalDelegation) and prevent unauthorized self-approval
        if (!string.IsNullOrWhiteSpace(_tenant.UserId) && !string.IsNullOrWhiteSpace(step.ApproverRoleId))
        {
            if (string.Equals(ar.RequesterIdentityId, _tenant.UserId, StringComparison.Ordinal) && _tenant.ActorRole != RoleIds.SuperAdmin)
                throw new ForbiddenException("Auto-approbation interdite : le demandeur ne peut pas approuver sa propre demande.");

            var callerRoles = await _authz.GetEffectiveRoleIdsAsync(orgId, _tenant.UserId, ct);
            var roleAuthorized = callerRoles.Contains(step.ApproverRoleId, StringComparer.Ordinal)
                || (step.ApproverRoleId == RoleIds.OrgAdmin && callerRoles.Contains(RoleIds.SuperAdmin, StringComparer.Ordinal));

            if (!roleAuthorized)
            {
                // Check active ApprovalDelegation
                var checkNow = _clock.UtcNow;
                var delegatorIds = await _db.ApprovalDelegations.AsNoTracking()
                    .Where(d => d.OrganizationId == orgId && d.DelegateUserId == _tenant.UserId && d.Active && d.StartsAt <= checkNow && d.EndsAt >= checkNow)
                    .Select(d => d.DelegatorUserId)
                    .ToListAsync(ct);

                foreach (var delegatorId in delegatorIds)
                {
                    var delegatorRoles = await _authz.GetEffectiveRoleIdsAsync(orgId, delegatorId, ct);
                    if (delegatorRoles.Contains(step.ApproverRoleId, StringComparer.Ordinal) ||
                        (step.ApproverRoleId == RoleIds.OrgAdmin && delegatorRoles.Contains(RoleIds.SuperAdmin, StringComparer.Ordinal)))
                    {
                        roleAuthorized = true;
                        break;
                    }
                }
            }

            if (!roleAuthorized)
                throw new ForbiddenException($"Seul un approbateur disposant du rôle '{step.ApproverRoleId}' (ou d'une délégation active) peut décider l'étape {step.StepOrder}.");
        }

        var now = _clock.UtcNow;
        var isApprove = string.Equals(req.Decision, "Approved", StringComparison.OrdinalIgnoreCase);
        step.Decision = isApprove ? "Approved" : "Rejected";
        step.ApproverUserId = _tenant.UserId;
        step.Comment = req.Comment;
        step.DecidedAt = now;

        if (!isApprove)
        {
            ar.Status = "Rejected";
            ar.DecidedAt = now;
        }
        else if (ar.CurrentStep < ar.TotalSteps)
        {
            ar.CurrentStep++;
        }
        else
        {
            await EnsureNoBlockingSoDAsync(orgId, ar.TargetIdentityId, ar.EntitlementId, ct);
            ar.Status = "Approved";
            ar.DecidedAt = now;
            _db.IdentityEntitlements.Add(new IdentityEntitlement
            {
                Id = $"ien-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                IdentityId = ar.TargetIdentityId,
                ApplicationId = ar.ApplicationId,
                EntitlementId = ar.EntitlementId,
                GrantedBy = _tenant.UserId ?? "system",
                GrantedAt = now,
                ExpiresAt = ar.ExpiresAt,
                Status = "Active"
            });

            if (string.Equals(ar.RequestType, "Role", StringComparison.OrdinalIgnoreCase) && !string.IsNullOrWhiteSpace(ar.RequestedRoleId))
            {
                var targetUser = await _db.Users.FirstOrDefaultAsync(u => u.OrganizationId == orgId && u.IdentityId == ar.TargetIdentityId, ct);
                if (targetUser is not null)
                {
                    await _authz.AssignRoleToUserAsync(targetUser.Id, new AssignRoleRequest(ar.RequestedRoleId, ar.ExpiresAt), ct);
                }
            }
        }

        _audit.Record(orgId, "ACCESS_REQUEST_DECIDED", "AccessRequest", ar.Id, $"Étape {step.StepOrder} : {step.Decision} (Statut: {ar.Status}).");
        await _db.SaveChangesAsync(ct);
        return ar;
    }

    public async Task<IReadOnlyList<CertificationCampaign>> ListCampaignsAsync(CancellationToken ct)
        => await _db.CertificationCampaigns.AsNoTracking()
            .Include(c => c.Items)
            .Where(c => c.OrganizationId == RequireOrg())
            .OrderByDescending(c => c.CreatedAt)
            .ToListAsync(ct);

    public async Task<CertificationCampaign> CreateCampaignAsync(CreateCertificationCampaignDto req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var now = _clock.UtcNow;
        var activeGrants = await _db.IdentityEntitlements.AsNoTracking()
            .Where(e => e.OrganizationId == orgId && e.Status == "Active")
            .ToListAsync(ct);

        var campaign = new CertificationCampaign
        {
            Id = $"cmp-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Name = req.Name.Trim(),
            Status = activeGrants.Count == 0 ? "Completed" : "Active",
            DueDate = req.DueDate,
            CreatedAt = now
        };
        foreach (var g in activeGrants)
        {
            campaign.Items.Add(new AccessReviewItem
            {
                Id = $"ari-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                CampaignId = campaign.Id,
                IdentityId = g.IdentityId,
                EntitlementId = g.EntitlementId,
                Decision = "Pending"
            });
        }

        _db.CertificationCampaigns.Add(campaign);
        _audit.Record(orgId, "CERTIFICATION_CAMPAIGN_CREATED", "CertificationCampaign", campaign.Id, $"Campagne '{campaign.Name}' ({campaign.Items.Count} accès à certifier).");
        await _db.SaveChangesAsync(ct);
        return campaign;
    }

    public async Task<AccessReviewItem> DecideReviewItemAsync(string itemId, DecideReviewItemDto req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var item = await _db.AccessReviewItems.FirstOrDefaultAsync(i => i.Id == itemId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Élément de revue introuvable.");

        var isCertify = string.Equals(req.Decision, "Certified", StringComparison.OrdinalIgnoreCase);
        item.Decision = isCertify ? "Certified" : "Revoked";
        item.ReviewerUserId = _tenant.UserId;
        item.ReviewedAt = _clock.UtcNow;

        if (!isCertify)
        {
            var grants = await _db.IdentityEntitlements
                .Where(e => e.OrganizationId == orgId && e.IdentityId == item.IdentityId && e.EntitlementId == item.EntitlementId && e.Status == "Active")
                .ToListAsync(ct);
            foreach (var g in grants) g.Status = "Revoked";
        }

        await _db.SaveChangesAsync(ct);
        return item;
    }

    public async Task<AccessRequest> CancelAccessRequestAsync(string id, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var ar = await _db.AccessRequests.FirstOrDefaultAsync(r => r.Id == id && r.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Demande d'accès introuvable.");
        if (ar.Status != "Pending")
            throw new ConflictException("Seule une demande en attente peut être annulée.");
        ar.Status = "Cancelled";
        ar.DecidedAt = _clock.UtcNow;
        _audit.Record(orgId, "ACCESS_REQUEST_CANCELLED", "AccessRequest", ar.Id, "Demande d'accès annulée.");
        await _db.SaveChangesAsync(ct);
        return ar;
    }

    public async Task<IReadOnlyList<ApprovalDelegation>> ListDelegationsAsync(CancellationToken ct)
        => await _db.ApprovalDelegations.AsNoTracking()
            .Where(d => d.OrganizationId == RequireOrg())
            .OrderByDescending(d => d.CreatedAt)
            .ToListAsync(ct);

    public async Task<ApprovalDelegation> CreateDelegationAsync(CreateApprovalDelegationDto req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var callerId = _tenant.UserId ?? throw new UnauthorizedDomainException("Utilisateur requis.");
        if (string.Equals(callerId, req.DelegateUserId, StringComparison.Ordinal))
            throw new BusinessRuleException("Impossible de déléguer à soi-même.");
        if (req.EndsAt <= req.StartsAt)
            throw new BusinessRuleException("La date de fin doit être postérieure au début.");

        var del = new ApprovalDelegation
        {
            Id = $"del-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            DelegatorUserId = callerId,
            DelegateUserId = req.DelegateUserId.Trim(),
            Reason = req.Reason.Trim(),
            StartsAt = req.StartsAt,
            EndsAt = req.EndsAt,
            Active = true,
            CreatedAt = _clock.UtcNow
        };
        _db.ApprovalDelegations.Add(del);
        _audit.Record(orgId, "APPROVAL_DELEGATION_CREATED", "ApprovalDelegation", del.Id, $"Délégation vers {del.DelegateUserId}.");
        await _db.SaveChangesAsync(ct);
        return del;
    }

    public async Task RevokeDelegationAsync(string id, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var del = await _db.ApprovalDelegations.FirstOrDefaultAsync(d => d.Id == id && d.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Délégation introuvable.");
        del.Active = false;
        _audit.Record(orgId, "APPROVAL_DELEGATION_REVOKED", "ApprovalDelegation", del.Id, "Délégation révoquée.");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<CertificationCampaign> EscalateCampaignAsync(string campaignId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var campaign = await _db.CertificationCampaigns.Include(c => c.Items)
            .FirstOrDefaultAsync(c => c.Id == campaignId && c.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Campagne introuvable.");
        var pendingCount = campaign.Items.Count(i => i.Decision == "Pending");
        _audit.Record(orgId, "CERTIFICATION_CAMPAIGN_ESCALATED", "CertificationCampaign", campaign.Id,
            $"Escalade déclenchée sur la campagne '{campaign.Name}' ({pendingCount} accès en attente).");
        await _db.SaveChangesAsync(ct);
        return campaign;
    }
}
