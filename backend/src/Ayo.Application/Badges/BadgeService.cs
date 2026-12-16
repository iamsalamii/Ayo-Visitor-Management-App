using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Badges;

public sealed record CreateBadgeRequest(string BadgeNumber, string TemplateId, string SiteId);
public sealed record UpdateBadgeStatusRequest(string NextStatus, string? Notes);

public sealed class BadgeService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly INotificationService _notifications;
    private readonly IClock _clock;

    public BadgeService(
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

    public async Task<IReadOnlyList<Badge>> ListAsync(string? siteId, string? status, CancellationToken ct)
    {
        var query = _db.Badges.AsNoTracking().AsQueryable();
        if (!_tenant.AllSitesAccess)
            query = query.Where(b => _tenant.AllowedSiteIds.Contains(b.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
        {
            if (!_tenant.HasSiteAccess(siteId)) throw new ForbiddenException("Accès refusé à ce site.");
            query = query.Where(b => b.SiteId == siteId);
        }
        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(b => b.Status == status);

        return await query.OrderBy(b => b.BadgeNumber).ToListAsync(ct);
    }

    public async Task<Badge> CreateAsync(CreateBadgeRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!_tenant.HasSiteAccess(req.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var number = req.BadgeNumber.Trim().ToUpperInvariant();
        if (await _db.Badges.AnyAsync(b => b.BadgeNumber == number, ct))
            throw new ConflictException($"Le badge {number} existe déjà.");

        var badge = new Badge
        {
            Id = $"bdg-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            BadgeNumber = number,
            TemplateId = req.TemplateId,
            SiteId = req.SiteId,
            Status = "Available"
        };
        _db.Badges.Add(badge);
        _audit.Record(orgId, "BADGE_CREATED", "Badge", badge.Id, $"Badge {number} ajouté à l'inventaire.", req.SiteId);
        await _db.SaveChangesAsync(ct);
        return badge;
    }

    public async Task<Badge> UpdateStatusAsync(string badgeId, UpdateBadgeStatusRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var badge = await _db.Badges.FirstOrDefaultAsync(b => b.Id == badgeId && b.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Badge introuvable.");

        if (!_tenant.HasSiteAccess(badge.SiteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var check = DomainStateMachines.CanTransitionBadge(badge.Status, req.NextStatus);
        if (!check.Ok) throw new BusinessRuleException(check.Reason!);

        badge.Status = req.NextStatus;
        if (req.Notes is not null) badge.Notes = req.Notes.Trim();

        if (req.NextStatus == "Available")
        {
            badge.AssignedVisitorId = null;
            badge.AssignedVisitId = null;
            badge.ReturnedAt = _clock.UtcNow;
        }
        else if (req.NextStatus == "Lost")
        {
            _notifications.Enqueue(orgId, "Badges", "Badge déclaré perdu",
                $"Le badge {badge.BadgeNumber} a été déclaré perdu.", badge.SiteId, "badge", badge.Id, "/app/badges/lost");
        }

        _audit.Record(orgId, "BADGE_STATUS_CHANGED", "Badge", badge.Id,
            $"Badge {badge.BadgeNumber} passé à {req.NextStatus}.", badge.SiteId);
        await _db.SaveChangesAsync(ct);
        return badge;
    }

    public Task<List<BadgeTemplate>> ListTemplatesAsync(CancellationToken ct)
        => _db.BadgeTemplates.AsNoTracking().OrderBy(t => t.Name).ToListAsync(ct);

    public async Task<BadgeTemplate> UpdateTemplateAsync(string id, BadgeTemplate patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var tpl = await _db.BadgeTemplates.FirstOrDefaultAsync(t => t.Id == id && t.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Modèle de badge introuvable.");

        tpl.Name = patch.Name;
        tpl.Category = patch.Category;
        tpl.AccentColor = patch.AccentColor;
        tpl.ShowPhoto = patch.ShowPhoto;
        tpl.ShowCompany = patch.ShowCompany;
        tpl.ShowHost = patch.ShowHost;
        tpl.ShowZone = patch.ShowZone;
        tpl.ShowQrCode = patch.ShowQrCode;
        tpl.Format = patch.Format;

        _audit.Record(orgId, "BADGE_TEMPLATE_UPDATED", "BadgeTemplate", tpl.Id, $"Modèle {tpl.Name} mis à jour.");
        await _db.SaveChangesAsync(ct);
        return tpl;
    }
}
