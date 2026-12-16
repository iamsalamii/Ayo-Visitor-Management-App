using Ayo.Application.Abstractions;
using Ayo.Application.Common;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Security;

public sealed record CreateRestrictionRequest(
    string VisitorId, string Reason, string StartDate, string? EndDate, string Scope, string? SiteId);

public sealed record CreateIncidentRequest(
    string Category, string Severity, string SiteId, string? ZoneId, string? VisitorId, string? VisitId, string Description, string AssigneeName);

public sealed record TransitionIncidentRequest(string NextStatus, string? Note);

public sealed class SecurityAndNotificationsService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly INotificationService _notifications;
    private readonly IClock _clock;

    public SecurityAndNotificationsService(
        IAppDbContext db, ITenantContext tenant, IAuditService audit, INotificationService notifications, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _notifications = notifications;
        _clock = clock;
    }

    public async Task<IReadOnlyList<AccessRestriction>> ListRestrictionsAsync(CancellationToken ct)
        => await _db.AccessRestrictions.AsNoTracking().OrderByDescending(r => r.CreatedAt).ToListAsync(ct);

    public async Task<AccessRestriction> CreateRestrictionAsync(CreateRestrictionRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var visitor = await _db.Visitors.FirstOrDefaultAsync(v => v.Id == req.VisitorId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");

        if (req.Scope == "Site Specific" && !string.IsNullOrWhiteSpace(req.SiteId) && !_tenant.HasSiteAccess(req.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var restriction = new AccessRestriction
        {
            Id = $"rst-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            VisitorId = visitor.Id,
            VisitorName = $"{visitor.FirstName} {visitor.LastName}",
            Reason = req.Reason.Trim(),
            StartDate = req.StartDate,
            EndDate = req.EndDate,
            Scope = req.Scope == "Site Specific" ? "Site Specific" : "All Sites",
            SiteId = req.Scope == "Site Specific" ? req.SiteId : null,
            Active = true,
            CreatedBy = _tenant.ActorName ?? "Security",
            CreatedAt = _clock.UtcNow
        };
        visitor.Status = "Restricted";
        visitor.UpdatedAt = _clock.UtcNow;

        _db.AccessRestrictions.Add(restriction);
        _notifications.Enqueue(orgId, "Security", "Restriction d'accès créée",
            $"{restriction.VisitorName} placé(e) sous restriction ({restriction.Scope}).",
            restriction.SiteId, "visitor", visitor.Id, "/app/security/restrictions");
        _audit.Record(orgId, "RESTRICTION_CREATED", "AccessRestriction", restriction.Id,
            $"Restriction créée pour {restriction.VisitorName} : {restriction.Reason}", restriction.SiteId);
        await _db.SaveChangesAsync(ct);
        return restriction;
    }

    public async Task<AccessRestriction> ToggleRestrictionAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var r = await _db.AccessRestrictions.FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Restriction introuvable.");
        r.Active = !r.Active;
        _audit.Record(orgId, "RESTRICTION_TOGGLED", "AccessRestriction", r.Id,
            $"Restriction {(r.Active ? "activée" : "désactivée")} pour {r.VisitorName}.", r.SiteId);
        await _db.SaveChangesAsync(ct);
        return r;
    }

    public async Task<IReadOnlyList<Incident>> ListIncidentsAsync(string? siteId, CancellationToken ct)
    {
        var query = _db.Incidents.AsNoTracking().Include(i => i.History).AsQueryable();
        if (!_tenant.AllSitesAccess)
            query = query.Where(i => _tenant.AllowedSiteIds.Contains(i.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(i => i.SiteId == siteId);
        }
        return await query.OrderByDescending(i => i.ReportedAt).ToListAsync(ct);
    }

    public async Task<Incident> CreateIncidentAsync(CreateIncidentRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!_tenant.HasSiteAccess(req.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var now = _clock.UtcNow;
        var incId = $"inc-{Guid.NewGuid():N}"[..16];
        var incident = new Incident
        {
            Id = incId,
            OrganizationId = orgId,
            Code = $"INC-{now:yyyy}-{Random.Shared.Next(100, 999)}",
            Category = req.Category,
            Severity = req.Severity,
            SiteId = req.SiteId,
            ZoneId = req.ZoneId,
            VisitorId = req.VisitorId,
            VisitId = req.VisitId,
            Description = req.Description.Trim(),
            ReportedAt = now,
            ReporterName = _tenant.ActorName ?? "Security",
            AssigneeName = string.IsNullOrWhiteSpace(req.AssigneeName) ? (_tenant.ActorName ?? "Security") : req.AssigneeName.Trim(),
            Status = "Open",
            History =
            [
                new IncidentHistoryEntry
                {
                    Id = $"inch-{Guid.NewGuid():N}"[..16],
                    OrganizationId = orgId,
                    IncidentId = incId,
                    Timestamp = now,
                    Actor = _tenant.ActorName ?? "Security",
                    Note = "Incident déclaré."
                }
            ]
        };

        _db.Incidents.Add(incident);
        _notifications.Enqueue(orgId, "Security", $"Incident {incident.Severity} déclaré",
            $"{incident.Code} ({incident.Category}) : {incident.Description}",
            incident.SiteId, "incident", incident.Id, "/app/security/incidents");
        _audit.Record(orgId, "INCIDENT_CREATED", "Incident", incident.Id,
            $"Incident {incident.Code} déclaré ({incident.Severity}).", incident.SiteId);
        await _db.SaveChangesAsync(ct);
        return incident;
    }

    public async Task<Incident> TransitionIncidentAsync(string id, TransitionIncidentRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var inc = await _db.Incidents.Include(i => i.History).FirstOrDefaultAsync(i => i.Id == id && i.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Incident introuvable.");
        if (!_tenant.HasSiteAccess(inc.SiteId)) throw new ForbiddenException("Accès refusé à ce site.");

        var check = DomainStateMachines.CanTransitionIncident(inc.Status, req.NextStatus);
        if (!check.Ok) throw new ConflictException(check.Reason!);

        inc.Status = req.NextStatus;
        inc.History.Add(new IncidentHistoryEntry
        {
            Id = $"inch-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            IncidentId = inc.Id,
            Timestamp = _clock.UtcNow,
            Actor = _tenant.ActorName ?? "Security",
            Note = string.IsNullOrWhiteSpace(req.Note) ? $"Statut passé à {req.NextStatus}" : req.Note.Trim()
        });

        _audit.Record(orgId, "INCIDENT_TRANSITIONED", "Incident", inc.Id,
            $"Incident {inc.Code} -> {req.NextStatus}.", inc.SiteId);
        await _db.SaveChangesAsync(ct);
        return inc;
    }

    public async Task<IReadOnlyList<Visit>> GetEmergencyRollCallAsync(string? siteId, CancellationToken ct)
    {
        var query = _db.Visits.AsNoTracking().Where(v => v.Status == "Checked-in");
        if (!_tenant.AllSitesAccess)
            query = query.Where(v => _tenant.AllowedSiteIds.Contains(v.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(v => v.SiteId == siteId);
        }
        return await query.OrderBy(v => v.SiteId).ThenBy(v => v.ActualCheckInAt).ToListAsync(ct);
    }

    public async Task<PagedResult<ActivityLog>> ListActivityLogsAsync(string? siteId, int page, int pageSize, CancellationToken ct)
    {
        var (p, ps) = PaginationHelper.Normalize(page, pageSize);
        var query = _db.ActivityLogs.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(l => l.SiteId == siteId);
        }
        var total = await query.CountAsync(ct);
        var items = await query.OrderByDescending(l => l.Timestamp).Skip((p - 1) * ps).Take(ps).ToListAsync(ct);
        return new PagedResult<ActivityLog>(items, p, ps, total);
    }

    public async Task<IReadOnlyList<NotificationItem>> ListNotificationsAsync(CancellationToken ct)
    {
        var userId = _tenant.UserId;
        return await _db.Notifications.AsNoTracking()
            .Where(n => n.RecipientUserId == null || n.RecipientUserId == userId)
            .OrderByDescending(n => n.CreatedAt)
            .Take(100)
            .ToListAsync(ct);
    }

    public async Task MarkNotificationReadAsync(string id, bool read, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var userId = _tenant.UserId;
        var n = await _db.Notifications.FirstOrDefaultAsync(
            x => x.Id == id && x.OrganizationId == orgId && (x.RecipientUserId == null || x.RecipientUserId == userId), ct)
            ?? throw new NotFoundException("Notification introuvable.");
        n.Read = read;
        await _db.SaveChangesAsync(ct);
    }

    public async Task MarkAllNotificationsReadAsync(CancellationToken ct)
    {
        var userId = _tenant.UserId;
        var items = await _db.Notifications
            .Where(n => !n.Read && (n.RecipientUserId == null || n.RecipientUserId == userId))
            .ToListAsync(ct);
        foreach (var item in items) item.Read = true;
        await _db.SaveChangesAsync(ct);
    }

    public async Task<NotificationPreferences> GetNotificationPreferencesAsync(CancellationToken ct)
    {
        var userId = _tenant.UserId ?? throw new UnauthorizedDomainException("Authentification requise.");
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        return await _db.NotificationPreferences.FirstOrDefaultAsync(p => p.UserId == userId, ct)
            ?? new NotificationPreferences { UserId = userId, OrganizationId = orgId };
    }

    public async Task<NotificationPreferences> UpdateNotificationPreferencesAsync(NotificationPreferences patch, CancellationToken ct)
    {
        var userId = _tenant.UserId ?? throw new UnauthorizedDomainException("Authentification requise.");
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var prefs = await _db.NotificationPreferences.FirstOrDefaultAsync(p => p.UserId == userId, ct);
        if (prefs is null)
        {
            prefs = new NotificationPreferences { UserId = userId, OrganizationId = orgId };
            _db.NotificationPreferences.Add(prefs);
        }
        prefs.Arrivals = patch.Arrivals;
        prefs.Approvals = patch.Approvals;
        prefs.Overstays = patch.Overstays;
        prefs.Security = patch.Security;
        prefs.Badges = patch.Badges;
        await _db.SaveChangesAsync(ct);
        return prefs;
    }
}
