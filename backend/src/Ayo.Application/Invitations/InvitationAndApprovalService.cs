using Ayo.Application.Abstractions;
using Ayo.Application.Common;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Invitations;

public sealed record CreateInvitationRequest(
    string VisitorId,
    string HostEmployeeId,
    string SiteId,
    string BuildingId,
    List<string> AllowedZoneIds,
    string PurposeId,
    string ScheduledDate,
    string ScheduledTime,
    int DurationMinutes,
    string Instructions,
    bool RequireCompliance,
    bool RequireSafetyBriefing,
    string? TemplateName,
    bool SaveAsDraft);

public sealed record CreateInvitationResult(Invitation Invitation, Visit Visit, string RawQrToken);
public sealed record DecideApprovalRequest(string Decision, string? Reason);

public sealed class InvitationAndApprovalService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IQrTokenService _qrService;
    private readonly IAuditService _audit;
    private readonly INotificationService _notifications;
    private readonly IClock _clock;

    public InvitationAndApprovalService(
        IAppDbContext db,
        ITenantContext tenant,
        IQrTokenService qrService,
        IAuditService audit,
        INotificationService notifications,
        IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _qrService = qrService;
        _audit = audit;
        _notifications = notifications;
        _clock = clock;
    }

    public async Task<PagedResult<Invitation>> ListInvitationsAsync(
        string? siteId, string? status, int page, int pageSize, CancellationToken ct)
    {
        var (p, ps) = PaginationHelper.Normalize(page, pageSize);
        var query = _db.Invitations.AsNoTracking().AsQueryable();

        if (!_tenant.AllSitesAccess)
            query = query.Where(i => _tenant.AllowedSiteIds.Contains(i.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(i => i.SiteId == siteId);
        }
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(i => i.Status == status);

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(i => i.CreatedAt)
            .Skip((p - 1) * ps)
            .Take(ps)
            .ToListAsync(ct);

        return new PagedResult<Invitation>(items, p, ps, total);
    }

    public async Task<Invitation> GetInvitationAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var inv = await _db.Invitations.AsNoTracking().FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Invitation introuvable.");
        if (!_tenant.HasSiteAccess(inv.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");
        return inv;
    }

    public async Task<CreateInvitationResult> CreateAsync(CreateInvitationRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!_tenant.HasSiteAccess(req.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var visitor = await _db.Visitors.FirstOrDefaultAsync(v => v.Id == req.VisitorId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");
        var visitorType = await _db.VisitorTypes.FirstOrDefaultAsync(t => t.Id == visitor.VisitorTypeId, ct);
        var workflow = await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == req.SiteId, ct)
            ?? await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == "default", ct);

        var requiresApproval = !req.SaveAsDraft &&
            ((visitorType?.RequiresApprovalByDefault ?? false) || (workflow?.RequireHostApproval ?? false));

        var now = _clock.UtcNow;
        var invId = $"inv-{Guid.NewGuid():N}"[..16];
        var (rawQr, qrHash, qrPreview) = _qrService.GenerateQrToken(invId, orgId);
        var validityDays = workflow?.InvitationValidityDays ?? 7;

        var invStatus = req.SaveAsDraft ? "Draft" : (requiresApproval ? "Pending Approval" : "Prepared");
        var visitStatus = requiresApproval ? "Pending Approval" : "Scheduled";

        await using var tx = await _db.BeginTransactionAsync(ct);

        var invitation = new Invitation
        {
            Id = invId,
            OrganizationId = orgId,
            Code = $"INV-{now:yyyy}-{Random.Shared.Next(1000, 9999)}",
            QrTokenHash = qrHash,
            QrTokenPreview = qrPreview,
            QrExpiresAt = now.AddDays(validityDays),
            VisitorId = visitor.Id,
            HostEmployeeId = req.HostEmployeeId,
            SiteId = req.SiteId,
            BuildingId = req.BuildingId,
            AllowedZoneIds = req.AllowedZoneIds ?? new(),
            PurposeId = req.PurposeId,
            ScheduledDate = req.ScheduledDate,
            ScheduledTime = req.ScheduledTime,
            DurationMinutes = req.DurationMinutes > 0 ? req.DurationMinutes : 60,
            Instructions = req.Instructions ?? string.Empty,
            RequireCompliance = req.RequireCompliance,
            RequireSafetyBriefing = req.RequireSafetyBriefing,
            Status = invStatus,
            TemplateName = req.TemplateName,
            CreatedByUserId = _tenant.UserId ?? "system",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Invitations.Add(invitation);

        var visit = new Visit
        {
            Id = $"vst-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = $"VST-{now:yyyy}-{Random.Shared.Next(1000, 9999)}",
            VisitorId = visitor.Id,
            HostEmployeeId = req.HostEmployeeId,
            SiteId = req.SiteId,
            BuildingId = req.BuildingId,
            ZoneId = req.AllowedZoneIds?.FirstOrDefault(),
            PurposeId = req.PurposeId,
            VisitorTypeId = visitor.VisitorTypeId,
            InvitationId = invitation.Id,
            ScheduledDate = req.ScheduledDate,
            ScheduledTime = req.ScheduledTime,
            ExpectedDurationMinutes = invitation.DurationMinutes,
            Status = visitStatus,
            Source = "Invitation",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Visits.Add(visit);

        if (requiresApproval)
        {
            var approval = new Approval
            {
                Id = $"apr-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                VisitId = visit.Id,
                InvitationId = invitation.Id,
                VisitorId = visitor.Id,
                SiteId = req.SiteId,
                RequestedByName = _tenant.ActorName ?? "System",
                ApproverEmployeeId = req.HostEmployeeId,
                Status = "Pending",
                CreatedAt = now
            };
            _db.Approvals.Add(approval);
            _notifications.Enqueue(orgId, "Approvals", "Nouvelle approbation requise",
                $"L'invitation {invitation.Code} pour {visitor.FirstName} {visitor.LastName} attend validation.",
                req.SiteId, "approval", approval.Id, "/app/approvals");
        }
        else
        {
            _notifications.Enqueue(orgId, "Invitations", "Invitation créée",
                $"Invitation {invitation.Code} préparée pour {visitor.FirstName} {visitor.LastName}.",
                req.SiteId, "invitation", invitation.Id, $"/app/invitations/{invitation.Id}");
        }

        _audit.Record(orgId, "INVITATION_CREATED", "Invitation", invitation.Id,
            $"Invitation {invitation.Code} créée ({invStatus}).", req.SiteId);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        return new CreateInvitationResult(invitation, visit, rawQr);
    }

    public async Task CancelInvitationAsync(string invitationId, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var inv = await _db.Invitations.FirstOrDefaultAsync(i => i.Id == invitationId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Invitation introuvable.");
        if (!_tenant.HasSiteAccess(inv.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var trans = DomainStateMachines.CanTransitionInvitation(inv.Status, "Cancelled");
        if (!trans.Ok) throw new ConflictException(trans.Reason!);

        inv.Status = "Cancelled";
        inv.QrRevokedAt = _clock.UtcNow;
        inv.UpdatedAt = _clock.UtcNow;

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.InvitationId == inv.Id, ct);
        if (visit is not null && DomainStateMachines.CanTransitionVisit(visit.Status, "Cancelled").Ok)
        {
            visit.Status = "Cancelled";
            visit.UpdatedAt = _clock.UtcNow;
        }

        _audit.Record(orgId, "INVITATION_CANCELLED", "Invitation", inv.Id, $"Invitation {inv.Code} annulée.", inv.SiteId);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<CreateInvitationResult> DuplicateInvitationAsync(string invitationId, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var src = await _db.Invitations.AsNoTracking()
            .FirstOrDefaultAsync(i => i.Id == invitationId && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Invitation introuvable.");
        if (!_tenant.HasSiteAccess(src.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        return await CreateAsync(new CreateInvitationRequest(
            src.VisitorId, src.HostEmployeeId, src.SiteId, src.BuildingId,
            src.AllowedZoneIds, src.PurposeId, src.ScheduledDate, src.ScheduledTime,
            src.DurationMinutes, src.Instructions, src.RequireCompliance, src.RequireSafetyBriefing,
            src.TemplateName, false), ct);
    }

    public async Task<IReadOnlyList<Approval>> ListApprovalsAsync(string? siteId, string? status, CancellationToken ct)
    {
        var query = _db.Approvals.AsNoTracking().AsQueryable();
        if (!_tenant.AllSitesAccess)
            query = query.Where(a => _tenant.AllowedSiteIds.Contains(a.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(a => a.SiteId == siteId);
        }
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(a => a.Status == status);

        return await query.OrderByDescending(a => a.CreatedAt).ToListAsync(ct);
    }

    public async Task<Approval> DecideApprovalAsync(string approvalId, DecideApprovalRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (req.Decision is not ("Approved" or "Rejected"))
            throw new BusinessRuleException("La décision doit être Approved ou Rejected.");

        await using var tx = await _db.BeginTransactionAsync(ct);
        var approval = await _db.Approvals.FirstOrDefaultAsync(a => a.Id == approvalId && a.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Demande d'approbation introuvable.");
        if (!_tenant.HasSiteAccess(approval.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");
        if (approval.Status != "Pending")
            throw new ConflictException("Cette demande d'approbation a déjà été traitée.");

        var now = _clock.UtcNow;
        approval.Status = req.Decision;
        approval.DecisionReason = req.Reason?.Trim();
        approval.DecidedAt = now;
        approval.DecidedByUserId = _tenant.UserId;

        if (!string.IsNullOrWhiteSpace(approval.InvitationId))
        {
            var inv = await _db.Invitations.FirstOrDefaultAsync(i => i.Id == approval.InvitationId, ct);
            if (inv is not null)
            {
                inv.Status = req.Decision == "Approved" ? "Prepared" : "Rejected";
                if (req.Decision == "Rejected") inv.QrRevokedAt = now;
                inv.UpdatedAt = now;
            }
        }

        if (!string.IsNullOrWhiteSpace(approval.VisitId))
        {
            var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == approval.VisitId, ct);
            if (visit is not null)
            {
                visit.Status = req.Decision == "Approved" ? "Approved" : "Rejected";
                if (req.Decision == "Rejected") visit.RejectionReason = req.Reason;
                visit.UpdatedAt = now;
            }
        }

        _notifications.Enqueue(orgId, "Approvals", $"Demande {req.Decision}",
            $"La demande d'approbation {approval.Id} a été {req.Decision}.",
            approval.SiteId, "approval", approval.Id, "/app/approvals");
        _audit.Record(orgId, $"APPROVAL_{req.Decision.ToUpperInvariant()}", "Approval", approval.Id,
            $"Approbation {approval.Id} : {req.Decision}. {req.Reason}".Trim(), approval.SiteId);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return approval;
    }
}
