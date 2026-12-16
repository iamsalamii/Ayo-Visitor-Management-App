using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Public;

public sealed record PublicInvitationDto(
    string Code,
    string Status,
    string ScheduledDate,
    string ScheduledTime,
    int DurationMinutes,
    string Instructions,
    bool RequireCompliance,
    bool RequireSafetyBriefing,
    DateTimeOffset? ConfirmedByVisitorAt,
    string VisitorDisplayName,
    string? VisitorOrganization,
    string HostDisplayName,
    string SiteName,
    string SiteAddress,
    string SiteCity,
    string PurposeLabel);

public sealed record KioskVerifyCodeRequest(string SiteId, string CodeOrToken);
public sealed record KioskVerifyResultDto(string Status, string? InvitationCode, string? Message);
public sealed record KioskCheckInRequest(string SiteId, string CodeOrToken);

public sealed record KioskRegisterRequest(
    string SiteId,
    string FirstName,
    string LastName,
    string Email,
    string PhoneCountryCode,
    string Phone,
    string Organization,
    string HostEmployeeId,
    string PurposeId,
    bool ComplianceAccepted);

public sealed record KioskRegisterResultDto(string Status, string VisitCode, string Message);
public sealed record KioskAssistanceRequest(string SiteId);

public sealed class PublicKioskService
{
    private readonly IAppDbContext _db;
    private readonly IQrTokenService _qrService;
    private readonly IAuditService _audit;
    private readonly INotificationService _notifications;
    private readonly IClock _clock;

    public PublicKioskService(
        IAppDbContext db,
        IQrTokenService qrService,
        IAuditService audit,
        INotificationService notifications,
        IClock clock)
    {
        _db = db;
        _qrService = qrService;
        _audit = audit;
        _notifications = notifications;
        _clock = clock;
    }

    public async Task<PublicInvitationDto> GetPublicInvitationAsync(string code, CancellationToken ct)
    {
        var norm = code.Trim().ToUpperInvariant();
        var inv = await _db.Invitations.AsNoTracking().FirstOrDefaultAsync(i => i.Code.ToUpper() == norm, ct)
            ?? throw new NotFoundException("Invitation introuvable.");

        var visitor = await _db.Visitors.AsNoTracking().FirstOrDefaultAsync(v => v.Id == inv.VisitorId, ct);
        var host = await _db.Employees.AsNoTracking().FirstOrDefaultAsync(e => e.Id == inv.HostEmployeeId, ct);
        var site = await _db.Sites.AsNoTracking().FirstOrDefaultAsync(s => s.Id == inv.SiteId, ct);
        var purpose = await _db.VisitPurposes.AsNoTracking().FirstOrDefaultAsync(p => p.Id == inv.PurposeId, ct);

        return new PublicInvitationDto(
            inv.Code, inv.Status, inv.ScheduledDate, inv.ScheduledTime, inv.DurationMinutes,
            inv.Instructions, inv.RequireCompliance, inv.RequireSafetyBriefing, inv.ConfirmedByVisitorAt,
            visitor is not null ? $"{visitor.FirstName} {visitor.LastName}" : "Visiteur",
            visitor?.OrganizationName,
            host is not null ? $"{host.FirstName} {host.LastName}" : "Hôte",
            site?.Name ?? "", site?.Address ?? "", site?.City ?? "",
            purpose?.LabelFr ?? "");
    }

    public async Task<PublicInvitationDto> ConfirmInvitationAsync(string code, CancellationToken ct)
    {
        var norm = code.Trim().ToUpperInvariant();
        var inv = await _db.Invitations.FirstOrDefaultAsync(i => i.Code.ToUpper() == norm, ct)
            ?? throw new NotFoundException("Invitation introuvable.");

        if (inv.Status is "Cancelled" or "Rejected" or "Expired" or "Used")
            throw new ConflictException($"Cette invitation ne peut plus être confirmée (statut : {inv.Status}).");

        inv.ConfirmedByVisitorAt ??= _clock.UtcNow;
        inv.UpdatedAt = _clock.UtcNow;

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.InvitationId == inv.Id, ct);
        if (visit is not null)
        {
            visit.ComplianceAccepted = true;
            visit.SafetyAccepted = true;
            visit.UpdatedAt = _clock.UtcNow;
        }

        _audit.Record(inv.OrganizationId, "INVITATION_CONFIRMED_BY_VISITOR", "Invitation", inv.Id,
            $"Invitation {inv.Code} confirmée par le visiteur.", inv.SiteId,
            actorNameOverride: "Visiteur Externe", actorRoleOverride: "External");
        await _db.SaveChangesAsync(ct);

        return await GetPublicInvitationAsync(inv.Code, ct);
    }

    public async Task<object> GetKioskBootstrapAsync(string? siteId, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(siteId))
            throw new BusinessRuleException("Le paramètre siteId est requis pour initialiser la borne Kiosk.");

        var targetSite = await _db.Sites.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == siteId && s.Status == "Active", ct)
            ?? throw new NotFoundException("Site Kiosk introuvable ou inactif.");

        var orgId = targetSite.OrganizationId;

        var sites = await _db.Sites.AsNoTracking()
            .Where(s => s.OrganizationId == orgId && s.Status == "Active")
            .Select(s => new { s.Id, s.Name, s.Code, s.City, s.DefaultLanguage })
            .ToListAsync(ct);

        // Minimized host list scoped strictly to the site's organization: NEVER expose personal emails or phones
        var hosts = await _db.Employees.AsNoTracking()
            .Where(e => e.OrganizationId == orgId && e.IsHost && e.Status == "Active")
            .Select(e => new { e.Id, e.FirstName, e.LastName, e.DepartmentId, e.SiteId })
            .ToListAsync(ct);

        var purposes = await _db.VisitPurposes.AsNoTracking()
            .Where(p => p.OrganizationId == orgId && p.Active)
            .Select(p => new { p.Id, p.LabelFr, p.LabelEn, p.DefaultDurationMinutes, p.RequiresComplianceSignature })
            .ToListAsync(ct);

        return new { siteId = targetSite.Id, sites, hosts, purposes };
    }

    public async Task<KioskVerifyResultDto> VerifyKioskCodeAsync(KioskVerifyCodeRequest req, CancellationToken ct)
    {
        var site = await _db.Sites.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == req.SiteId && s.Status == "Active", ct)
            ?? throw new NotFoundException("Site Kiosk introuvable ou inactif.");

        var inv = await FindInvitationByCodeOrQrAsync(req.CodeOrToken, site.OrganizationId, ct);
        if (inv is null)
            throw new NotFoundException("Code non reconnu. Veuillez vérifier votre invitation ou demander l'assistance.");

        if (inv.QrRevokedAt is not null || inv.Status is "Cancelled" or "Rejected" or "Expired")
            return new KioskVerifyResultDto("assistance", inv.Code, $"Cette invitation est \"{inv.Status}\". Veuillez vous rapprocher de l'accueil.");

        if (inv.QrExpiresAt <= _clock.UtcNow || inv.Status == "Used" || inv.QrUsedAt is not null)
            return new KioskVerifyResultDto("assistance", inv.Code, "Ce code a déjà été utilisé ou est expiré. Veuillez vous rapprocher de l'accueil.");

        if (inv.Status == "Pending Approval")
            return new KioskVerifyResultDto("pending-reception", inv.Code, "Votre invitation est en attente d'approbation. La réception va finaliser votre accueil.");

        return new KioskVerifyResultDto("valid", inv.Code, null);
    }

    public async Task<KioskRegisterResultDto> CheckInFromKioskAsync(KioskCheckInRequest req, CancellationToken ct)
    {
        var site = await _db.Sites.AsNoTracking()
            .FirstOrDefaultAsync(s => s.Id == req.SiteId && s.Status == "Active", ct)
            ?? throw new NotFoundException("Site Kiosk introuvable ou inactif.");

        await using var tx = await _db.BeginTransactionAsync(ct);

        var inv = await FindInvitationByCodeOrQrAsync(req.CodeOrToken, site.OrganizationId, ct)
            ?? throw new NotFoundException("Invitation introuvable.");

        var now = _clock.UtcNow;
        if (inv.QrRevokedAt is not null || inv.QrExpiresAt <= now || inv.QrUsedAt is not null || inv.Status == "Used")
            throw new ConflictException("Ce QR Code n'est plus valide ou a déjà été utilisé.");

        if (inv.Status is "Cancelled" or "Rejected" or "Expired" or "Pending Approval")
            throw new ConflictException($"Check-in impossible pour le statut {inv.Status}.");

        var visit = await _db.Visits.FirstOrDefaultAsync(v => v.InvitationId == inv.Id, ct)
            ?? throw new NotFoundException("Visite associée introuvable.");

        if (visit.Status == "Checked-in")
            throw new ConflictException("Visite déjà enregistrée.");

        var todayYmd = now.ToString("yyyy-MM-dd");
        var restrictions = await _db.AccessRestrictions.Where(r => r.VisitorId == inv.VisitorId && r.Active).ToListAsync(ct);
        if (DomainStateMachines.FindActiveRestriction(inv.VisitorId, visit.SiteId, restrictions, todayYmd) is not null)
            throw new ForbiddenException("Intervention de la réception requise.");

        visit.Status = "Checked-in";
        visit.ActualCheckInAt = now;
        visit.ComplianceAccepted = true;
        visit.SafetyAccepted = true;
        visit.UpdatedAt = now;

        inv.Status = "Used";
        inv.QrUsedAt = now;
        inv.UpdatedAt = now;

        var badge = await _db.Badges.FirstOrDefaultAsync(b => b.SiteId == visit.SiteId && b.Status == "Available", ct);
        if (badge is not null)
        {
            badge.Status = "Assigned";
            badge.AssignedVisitorId = visit.VisitorId;
            badge.AssignedVisitId = visit.Id;
            badge.AssignedAt = now;
            visit.BadgeId = badge.Id;
        }

        _notifications.Enqueue(inv.OrganizationId, "Arrivals", "Check-in Kiosk",
            $"Un visiteur invité ({visit.Code}) s'est enregistré sur la borne Kiosk.",
            visit.SiteId, "visit", visit.Id, $"/app/visits/{visit.Id}");
        _audit.Record(inv.OrganizationId, "KIOSK_CHECKIN", "Visit", visit.Id,
            $"Check-in borne Kiosk pour {visit.Code}.", visit.SiteId,
            actorNameOverride: "Borne Kiosk", actorRoleOverride: "Kiosk");

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        var badgeInfo = badge is not null ? $" Badge préparé : {badge.BadgeNumber}." : "";
        return new KioskRegisterResultDto("checked-in", visit.Code, $"Enregistrement terminé. Votre hôte a été notifié.{badgeInfo}");
    }

    public async Task<KioskRegisterResultDto> RegisterWalkInFromKioskAsync(KioskRegisterRequest req, CancellationToken ct)
    {
        if (!req.ComplianceAccepted)
            throw new BusinessRuleException("Veuillez accepter les consignes de sécurité et RGPD.");

        var site = await _db.Sites.AsNoTracking().FirstOrDefaultAsync(s => s.Id == req.SiteId && s.Status == "Active", ct)
            ?? throw new NotFoundException("Site introuvable ou inactif.");

        var building = await _db.Buildings.AsNoTracking().FirstOrDefaultAsync(b => b.SiteId == site.Id, ct);
        var defaultType = await _db.VisitorTypes.AsNoTracking().FirstOrDefaultAsync(t => t.Active, ct);
        var workflow = await _db.WorkflowConfigs.AsNoTracking().FirstOrDefaultAsync(w => w.SiteId == site.Id, ct)
            ?? await _db.WorkflowConfigs.AsNoTracking().FirstOrDefaultAsync(w => w.SiteId == "default", ct);

        var now = _clock.UtcNow;
        var visitor = new Visitor
        {
            Id = $"vis-{Guid.NewGuid():N}"[..16],
            OrganizationId = site.OrganizationId,
            FirstName = req.FirstName.Trim(),
            LastName = req.LastName.Trim(),
            Email = req.Email?.Trim() ?? string.Empty,
            PhoneCountryCode = string.IsNullOrWhiteSpace(req.PhoneCountryCode) ? "+33" : req.PhoneCountryCode,
            Phone = req.Phone?.Trim() ?? string.Empty,
            OrganizationName = req.Organization?.Trim() ?? string.Empty,
            VisitorTypeId = defaultType?.Id ?? "vt-client",
            Status = "Active",
            PreferredLanguage = "fr",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Visitors.Add(visitor);

        var spontaneousAllowed = (workflow?.AllowSpontaneousCheckIn ?? true) && !(workflow?.RequireApprovalForWalkIn ?? false);
        var visit = new Visit
        {
            Id = $"vst-{Guid.NewGuid():N}"[..16],
            OrganizationId = site.OrganizationId,
            Code = $"VST-{now:yyyy}-{Random.Shared.Next(1000, 9999)}",
            VisitorId = visitor.Id,
            HostEmployeeId = req.HostEmployeeId,
            SiteId = site.Id,
            BuildingId = building?.Id ?? string.Empty,
            PurposeId = req.PurposeId,
            VisitorTypeId = visitor.VisitorTypeId,
            ScheduledDate = now.ToString("yyyy-MM-dd"),
            ScheduledTime = now.ToString("HH:mm"),
            ExpectedDurationMinutes = 60,
            Status = spontaneousAllowed ? "Checked-in" : "Pending Approval",
            ActualCheckInAt = spontaneousAllowed ? now : null,
            ComplianceAccepted = true,
            SafetyAccepted = true,
            Source = "Kiosk",
            CreatedAt = now,
            UpdatedAt = now
        };
        _db.Visits.Add(visit);

        _notifications.Enqueue(site.OrganizationId, "Arrivals", "Enregistrement Kiosk",
            $"{visitor.FirstName} {visitor.LastName} s'est enregistré(e) sur la borne ({site.Code}).",
            site.Id, "visit", visit.Id, $"/app/visits/{visit.Id}");
        _audit.Record(site.OrganizationId, "KIOSK_WALKIN", "Visit", visit.Id,
            $"Enregistrement spontané Kiosk ({visit.Status}).", site.Id,
            actorNameOverride: "Borne Kiosk", actorRoleOverride: "Kiosk");

        await _db.SaveChangesAsync(ct);

        return spontaneousAllowed
            ? new KioskRegisterResultDto("checked-in", visit.Code, "Enregistrement terminé. Votre hôte a été notifié.")
            : new KioskRegisterResultDto("pending-reception", visit.Code, "Demande enregistrée. Veuillez patienter à la réception.");
    }

    public async Task RequestAssistanceAsync(KioskAssistanceRequest req, CancellationToken ct)
    {
        var site = await _db.Sites.AsNoTracking().FirstOrDefaultAsync(s => s.Id == req.SiteId, ct)
            ?? throw new NotFoundException("Site introuvable.");
        _notifications.Enqueue(site.OrganizationId, "System", "Assistance Kiosk demandée",
            $"Un visiteur demande de l'aide sur la borne du site {site.Name}.",
            site.Id, targetRoute: "/app/reception/queue");
        _audit.Record(site.OrganizationId, "KIOSK_ASSISTANCE", "Site", site.Id,
            $"Demande d'assistance borne {site.Code}.", site.Id,
            actorNameOverride: "Borne Kiosk", actorRoleOverride: "Kiosk");
        await _db.SaveChangesAsync(ct);
    }

    private async Task<Invitation?> FindInvitationByCodeOrQrAsync(string codeOrToken, string organizationId, CancellationToken ct)
    {
        var trimmed = codeOrToken.Trim();
        var hash = _qrService.HashQrToken(trimmed);
        var upper = trimmed.ToUpperInvariant();
        return await _db.Invitations.FirstOrDefaultAsync(
            i => i.OrganizationId == organizationId && (i.QrTokenHash == hash || i.Code.ToUpper() == upper), ct);
    }
}
