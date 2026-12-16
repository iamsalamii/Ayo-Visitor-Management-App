using Ayo.Application.Abstractions;
using Ayo.Application.Common;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Visits;

public sealed record PerformCheckInRequest(
    string? BadgeId,
    DateTimeOffset? CheckInAt,
    bool OverrideSiteMismatch,
    bool AllowWithoutBadge,
    bool ComplianceAccepted,
    bool SafetyAccepted);

public sealed record CreateWalkInRequest(
    string VisitorId,
    string HostEmployeeId,
    string SiteId,
    string BuildingId,
    string? ZoneId,
    string PurposeId,
    int DurationMinutes,
    string? BadgeId,
    bool ComplianceAccepted,
    bool SafetyAccepted,
    bool ImmediateCheckIn,
    string? Notes);

public sealed record PerformCheckOutRequest(
    bool BadgeReturned,
    string? BadgeCondition,
    DateTimeOffset? CheckOutAt,
    string? Notes);

public sealed record CorrectCheckOutRequest(string Reason);
public sealed record ExtendVisitRequest(int ExtraMinutes);
public sealed record CancelVisitRequest(string? Reason);

public sealed class VisitAndCheckInService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly INotificationService _notifications;
    private readonly IClock _clock;

    public VisitAndCheckInService(
        IAppDbContext db,
        ITenantContext tenant,
        IAuditService audit,
        INotificationService notifications,
        IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _notifications = notifications;
        _clock = clock;
    }

    public async Task<PagedResult<Visit>> ListAsync(
        string? siteId, string? status, string? q, string? date, int page, int pageSize, CancellationToken ct)
    {
        var (p, ps) = PaginationHelper.Normalize(page, pageSize);
        var query = _db.Visits.AsNoTracking().AsQueryable();

        if (!_tenant.AllSitesAccess)
            query = query.Where(v => _tenant.AllowedSiteIds.Contains(v.SiteId));

        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(v => v.SiteId == siteId);
        }
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(v => v.Status == status);
        if (!string.IsNullOrWhiteSpace(date))
            query = query.Where(v => v.ScheduledDate == date);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            var matchingVisitorIds = _db.Visitors
                .Where(vis => vis.FirstName.ToLower().Contains(term) || vis.LastName.ToLower().Contains(term) || vis.OrganizationName.ToLower().Contains(term))
                .Select(vis => vis.Id);
            query = query.Where(v => v.Code.ToLower().Contains(term) || matchingVisitorIds.Contains(v.VisitorId));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(v => v.ScheduledDate)
            .ThenByDescending(v => v.ScheduledTime)
            .Skip((p - 1) * ps)
            .Take(ps)
            .ToListAsync(ct);

        return new PagedResult<Visit>(items, p, ps, total);
    }

    public async Task<Visit> GetByIdAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var visit = await _db.Visits.AsNoTracking().FirstOrDefaultAsync(v => v.Id == id && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");
        if (!_tenant.HasSiteAccess(visit.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");
        return visit;
    }

    public async Task<Visit> PerformCheckInAsync(string visitId, PerformCheckInRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        await using var tx = await _db.BeginTransactionAsync(ct);

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == visitId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");

        if (!_tenant.HasSiteAccess(visit.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        if (visit.Status == "Checked-in")
            throw new ConflictException("Cette visite est déjà enregistrée comme présente (Checked-in).");

        var trans = DomainStateMachines.CanTransitionVisit(visit.Status, "Checked-in");
        if (!trans.Ok)
            throw new ConflictException(trans.Reason!);

        var visitor = await _db.Visitors.FirstOrDefaultAsync(v => v.Id == visit.VisitorId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");
        if (visitor.Status == "Archived")
            throw new BusinessRuleException("Impossible d'enregistrer un visiteur archivé.");

        var todayYmd = _clock.UtcNow.ToString("yyyy-MM-dd");
        var restrictions = await _db.AccessRestrictions
            .Where(r => r.VisitorId == visitor.Id && r.Active)
            .ToListAsync(ct);
        var activeRestriction = DomainStateMachines.FindActiveRestriction(visitor.Id, visit.SiteId, restrictions, todayYmd);
        if (activeRestriction is not null)
        {
            _audit.Record(orgId, "CHECKIN_BLOCKED_RESTRICTION", "Visit", visit.Id,
                $"Check-in bloqué par restriction ({activeRestriction.Reason}).", visit.SiteId, "Blocked");
            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
            throw new ForbiddenException($"Accès refusé : restriction active ({activeRestriction.Reason}).");
        }

        var workflow = await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == visit.SiteId, ct)
            ?? await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == "default", ct);

        if ((workflow?.RequireComplianceSignature ?? true) && !req.ComplianceAccepted && !visit.ComplianceAccepted)
            throw new BusinessRuleException("L'acceptation des consignes de conformité et sécurité est requise.");

        if ((workflow?.RequireBadgeForCheckIn ?? true) && string.IsNullOrWhiteSpace(req.BadgeId) && !req.AllowWithoutBadge)
            throw new BusinessRuleException("Un badge doit être attribué pour effectuer le check-in.");

        if (!string.IsNullOrWhiteSpace(req.BadgeId))
        {
            var badge = await _db.Badges.FirstOrDefaultAsync(b => b.Id == req.BadgeId, ct)
                ?? throw new NotFoundException("Badge introuvable.");
            if (badge.Status != "Available")
                throw new ConflictException($"Le badge {badge.BadgeNumber} n'est pas disponible (statut : {badge.Status}).");
            if (badge.SiteId != visit.SiteId && !req.OverrideSiteMismatch)
                throw new BusinessRuleException("Le badge appartient à un autre site.");

            badge.Status = "Assigned";
            badge.AssignedVisitorId = visitor.Id;
            badge.AssignedVisitId = visit.Id;
            badge.AssignedAt = _clock.UtcNow;
            badge.ReturnedAt = null;
            visit.BadgeId = badge.Id;
        }

        var checkInAt = req.CheckInAt ?? _clock.UtcNow;
        visit.Status = "Checked-in";
        visit.ActualCheckInAt = checkInAt;
        visit.ComplianceAccepted = req.ComplianceAccepted || visit.ComplianceAccepted;
        visit.SafetyAccepted = req.SafetyAccepted || visit.SafetyAccepted;
        visit.UpdatedAt = _clock.UtcNow;

        if (!string.IsNullOrWhiteSpace(visit.InvitationId))
        {
            var inv = await _db.Invitations.FirstOrDefaultAsync(i => i.Id == visit.InvitationId, ct);
            if (inv is not null && inv.Status != "Used")
            {
                if (inv.QrRevokedAt is not null)
                    throw new ForbiddenException("Le QR Code de cette invitation a été révoqué.");
                inv.Status = "Used";
                inv.QrUsedAt = _clock.UtcNow;
                inv.UpdatedAt = _clock.UtcNow;
            }
        }

        _db.ConsentRecords.Add(new ConsentRecord
        {
            Id = $"cns-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            VisitorId = visitor.Id,
            VisitId = visit.Id,
            ConsentType = "GDPR_AND_SAFETY",
            Accepted = visit.ComplianceAccepted,
            AcceptedAt = _clock.UtcNow,
            Source = visit.Source
        });

        _notifications.Enqueue(orgId, "Arrivals", "Visiteur arrivé",
            $"{visitor.FirstName} {visitor.LastName} est enregistré(e) à la réception ({visit.Code}).",
            visit.SiteId, "visit", visit.Id, $"/app/visits/{visit.Id}");

        _audit.Record(orgId, "VISIT_CHECKIN", "Visit", visit.Id,
            $"Check-in effectué pour {visitor.FirstName} {visitor.LastName}.", visit.SiteId);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return visit;
    }

    public async Task<Visit> CreateWalkInAsync(CreateWalkInRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!_tenant.HasSiteAccess(req.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var visitor = await _db.Visitors.FirstOrDefaultAsync(v => v.Id == req.VisitorId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");

        var now = _clock.UtcNow;
        var todayYmd = now.ToString("yyyy-MM-dd");
        var workflow = await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == req.SiteId, ct)
            ?? await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.SiteId == "default", ct);

        var requiresApproval = workflow?.RequireApprovalForWalkIn ?? false;
        var visit = new Visit
        {
            Id = $"vst-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            Code = $"VST-{now:yyyy}-{Random.Shared.Next(1000, 9999)}",
            VisitorId = visitor.Id,
            HostEmployeeId = req.HostEmployeeId,
            SiteId = req.SiteId,
            BuildingId = req.BuildingId,
            ZoneId = req.ZoneId,
            PurposeId = req.PurposeId,
            VisitorTypeId = visitor.VisitorTypeId,
            ScheduledDate = todayYmd,
            ScheduledTime = now.ToString("HH:mm"),
            ExpectedDurationMinutes = req.DurationMinutes > 0 ? req.DurationMinutes : 60,
            Status = requiresApproval ? "Pending Approval" : "Scheduled",
            ComplianceAccepted = req.ComplianceAccepted,
            SafetyAccepted = req.SafetyAccepted,
            Source = "WalkIn",
            Notes = req.Notes,
            CreatedAt = now,
            UpdatedAt = now
        };

        _db.Visits.Add(visit);
        if (requiresApproval)
        {
            _db.Approvals.Add(new Approval
            {
                Id = $"apr-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                VisitId = visit.Id,
                VisitorId = visitor.Id,
                SiteId = visit.SiteId,
                RequestedByName = _tenant.ActorName ?? "Reception",
                ApproverEmployeeId = req.HostEmployeeId,
                Status = "Pending",
                CreatedAt = now
            });
        }

        _audit.Record(orgId, "VISIT_WALKIN_CREATED", "Visit", visit.Id,
            $"Visite spontanée {visit.Code} créée pour {visitor.FirstName} {visitor.LastName}.", visit.SiteId);
        await _db.SaveChangesAsync(ct);

        if (req.ImmediateCheckIn && !requiresApproval)
        {
            return await PerformCheckInAsync(visit.Id, new PerformCheckInRequest(
                req.BadgeId, now, false, string.IsNullOrWhiteSpace(req.BadgeId),
                req.ComplianceAccepted, req.SafetyAccepted), ct);
        }

        return visit;
    }

    public async Task<Visit> PerformCheckOutAsync(string visitId, PerformCheckOutRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        await using var tx = await _db.BeginTransactionAsync(ct);

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == visitId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");

        if (!_tenant.HasSiteAccess(visit.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var trans = DomainStateMachines.CanTransitionVisit(visit.Status, "Checked-out");
        if (!trans.Ok) throw new ConflictException(trans.Reason!);

        var checkOutAt = req.CheckOutAt ?? _clock.UtcNow;
        visit.Status = "Checked-out";
        visit.ActualCheckOutAt = checkOutAt;
        if (visit.ActualCheckInAt.HasValue)
            visit.ActualDurationMinutes = DomainStateMachines.CalculateDurationMinutes(visit.ActualCheckInAt.Value, checkOutAt);
        if (!string.IsNullOrWhiteSpace(req.Notes))
            visit.Notes = req.Notes.Trim();
        visit.UpdatedAt = _clock.UtcNow;

        if (!string.IsNullOrWhiteSpace(visit.BadgeId))
        {
            var badge = await _db.Badges.FirstOrDefaultAsync(b => b.Id == visit.BadgeId, ct);
            if (badge is not null)
            {
                if (req.BadgeReturned)
                {
                    badge.Status = req.BadgeCondition is "Lost" or "Damaged" ? req.BadgeCondition : "Available";
                    badge.AssignedVisitorId = null;
                    badge.AssignedVisitId = null;
                    badge.ReturnedAt = checkOutAt;
                }
                else
                {
                    badge.Status = req.BadgeCondition == "Lost" ? "Lost" : "Assigned";
                    if (badge.Status == "Lost")
                    {
                        _notifications.Enqueue(orgId, "Badges", "Badge perdu au départ",
                            $"Le badge {badge.BadgeNumber} n'a pas été restitué (visite {visit.Code}).",
                            visit.SiteId, "badge", badge.Id, "/app/badges/lost");
                    }
                }
            }
        }

        _notifications.Enqueue(orgId, "Departures", "Départ enregistré",
            $"La visite {visit.Code} est clôturée ({visit.ActualDurationMinutes ?? 0} min).",
            visit.SiteId, "visit", visit.Id, $"/app/visits/{visit.Id}");

        _audit.Record(orgId, "VISIT_CHECKOUT", "Visit", visit.Id,
            $"Check-out effectué ({visit.ActualDurationMinutes ?? 0} min).", visit.SiteId);

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return visit;
    }

    public async Task<Visit> CorrectCheckOutErrorAsync(string visitId, CorrectCheckOutRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == visitId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");
        if (!_tenant.HasSiteAccess(visit.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var trans = DomainStateMachines.CanTransitionVisit(visit.Status, "Checked-in", allowCorrection: true);
        if (!trans.Ok) throw new ConflictException(trans.Reason!);

        visit.Status = "Checked-in";
        visit.ActualCheckOutAt = null;
        visit.ActualDurationMinutes = null;
        visit.UpdatedAt = _clock.UtcNow;

        _audit.Record(orgId, "VISIT_CHECKOUT_CORRECTED", "Visit", visit.Id,
            $"Réouverture de visite après check-out : {req.Reason}", visit.SiteId);
        await _db.SaveChangesAsync(ct);
        return visit;
    }

    public async Task<Visit> ExtendDurationAsync(string visitId, ExtendVisitRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (req.ExtraMinutes <= 0 || req.ExtraMinutes > 480)
            throw new BusinessRuleException("La prolongation doit être comprise entre 1 et 480 minutes.");

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == visitId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");
        if (!_tenant.HasSiteAccess(visit.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");
        if (visit.Status != "Checked-in")
            throw new ConflictException("Seule une visite active peut être prolongée.");

        visit.ExpectedDurationMinutes += req.ExtraMinutes;
        visit.UpdatedAt = _clock.UtcNow;
        _audit.Record(orgId, "VISIT_EXTENDED", "Visit", visit.Id,
            $"Durée prolongée de +{req.ExtraMinutes} min.", visit.SiteId);
        await _db.SaveChangesAsync(ct);
        return visit;
    }

    public async Task<Visit> CancelAsync(string visitId, CancelVisitRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.Id == visitId && v.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visite introuvable.");
        if (!_tenant.HasSiteAccess(visit.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var trans = DomainStateMachines.CanTransitionVisit(visit.Status, "Cancelled");
        if (!trans.Ok) throw new ConflictException(trans.Reason!);

        visit.Status = "Cancelled";
        visit.RejectionReason = req.Reason;
        visit.UpdatedAt = _clock.UtcNow;

        _audit.Record(orgId, "VISIT_CANCELLED", "Visit", visit.Id,
            $"Visite {visit.Code} annulée. {req.Reason}".Trim(), visit.SiteId);
        await _db.SaveChangesAsync(ct);
        return visit;
    }

    public async Task NotifyHostAsync(string visitId, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var visit = await _db.Visits.AsNoTracking().FirstOrDefaultAsync(v => v.Id == visitId, ct)
            ?? throw new NotFoundException("Visite introuvable.");
        if (!_tenant.HasSiteAccess(visit.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var visitor = await _db.Visitors.AsNoTracking().FirstOrDefaultAsync(v => v.Id == visit.VisitorId, ct);
        _notifications.Enqueue(orgId, "Arrivals", "Rappel arrivée visiteur",
            $"{visitor?.FirstName} {visitor?.LastName} attend votre accueil ({visit.Code}).",
            visit.SiteId, "visit", visit.Id, $"/app/visits/{visit.Id}");
        _audit.Record(orgId, "HOST_NOTIFIED", "Visit", visit.Id, "Notification d'arrivée envoyée à l'hôte.", visit.SiteId);
        await _db.SaveChangesAsync(ct);
    }
}
