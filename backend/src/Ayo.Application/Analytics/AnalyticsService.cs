using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.StateMachines;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Analytics;

public sealed record DashboardKpisDto(
    int TotalVisitorsToday,
    int CurrentlyPresent,
    int ExpectedVisitsToday,
    int PendingCheckIns,
    int PendingApprovals,
    int CompletedVisits,
    int CancelledVisits,
    int OpenSecurityAlerts,
    int UnreturnedBadges,
    int OverdueVisits,
    int AverageDurationMinutes);

public sealed record DistributionItemDto(string Id, string Name, int Count, string? Extra = null);

public sealed record AnalyticsOverviewDto(
    DashboardKpisDto Kpis,
    IReadOnlyList<DistributionItemDto> ByVisitorType,
    IReadOnlyList<DistributionItemDto> BySite,
    IReadOnlyList<DistributionItemDto> ByPurpose,
    IReadOnlyList<DistributionItemDto> TopHosts);

public sealed class AnalyticsService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IClock _clock;

    public AnalyticsService(IAppDbContext db, ITenantContext tenant, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _clock = clock;
    }

    public async Task<AnalyticsOverviewDto> GetOverviewAsync(string? siteId, int daysWindow, CancellationToken ct)
    {
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all" && !_tenant.HasSiteAccess(siteId))
            throw new ForbiddenException("Accès refusé à ce site.");

        var now = _clock.UtcNow;
        var todayYmd = now.ToString("yyyy-MM-dd");
        var window = daysWindow is 7 or 30 or 90 ? daysWindow : 30;
        var minDateYmd = now.AddDays(-window).ToString("yyyy-MM-dd");

        var visitsQuery = _db.Visits.AsNoTracking().AsQueryable();
        if (!_tenant.AllSitesAccess)
            visitsQuery = visitsQuery.Where(v => _tenant.AllowedSiteIds.Contains(v.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all")
            visitsQuery = visitsQuery.Where(v => v.SiteId == siteId);

        var allSiteVisits = await visitsQuery.ToListAsync(ct);
        var windowVisits = allSiteVisits.Where(v => string.CompareOrdinal(v.ScheduledDate, minDateYmd) >= 0).ToList();
        var todayVisits = allSiteVisits.Where(v => v.ScheduledDate == todayYmd).ToList();

        var totalVisitorsToday = todayVisits
            .Where(v => v.Status is not ("Cancelled" or "Rejected"))
            .Select(v => v.VisitorId)
            .Distinct()
            .Count();

        var currentlyPresent = allSiteVisits.Count(v => v.Status == "Checked-in");
        var expectedVisitsToday = todayVisits.Count(v => v.Status is "Scheduled" or "Approved" or "Pending Approval");
        var pendingCheckIns = todayVisits.Count(v => v.Status is "Scheduled" or "Approved");

        var approvalsQuery = _db.Approvals.AsNoTracking().Where(a => a.Status == "Pending");
        if (!_tenant.AllSitesAccess) approvalsQuery = approvalsQuery.Where(a => _tenant.AllowedSiteIds.Contains(a.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all") approvalsQuery = approvalsQuery.Where(a => a.SiteId == siteId);
        var pendingApprovals = await approvalsQuery.CountAsync(ct);

        var completedVisits = windowVisits.Count(v => v.Status == "Checked-out");
        var cancelledVisits = windowVisits.Count(v => v.Status == "Cancelled");

        var incQuery = _db.Incidents.AsNoTracking().Where(i => i.Status == "Open" || i.Status == "Under Review" || i.Status == "In Progress");
        if (!_tenant.AllSitesAccess) incQuery = incQuery.Where(i => _tenant.AllowedSiteIds.Contains(i.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all") incQuery = incQuery.Where(i => i.SiteId == siteId);
        var openAlerts = await incQuery.CountAsync(ct);

        var badgesQuery = _db.Badges.AsNoTracking().Where(b => b.Status == "Assigned");
        if (!_tenant.AllSitesAccess) badgesQuery = badgesQuery.Where(b => _tenant.AllowedSiteIds.Contains(b.SiteId));
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all") badgesQuery = badgesQuery.Where(b => b.SiteId == siteId);
        var assignedBadges = await badgesQuery.ToListAsync(ct);
        var visitMap = allSiteVisits.ToDictionary(v => v.Id);
        var unreturnedBadges = assignedBadges.Count(b =>
            b.AssignedVisitId is null ||
            (visitMap.TryGetValue(b.AssignedVisitId, out var lv) && (lv.Status == "Checked-out" || DomainStateMachines.IsVisitOverdue(lv, now))));

        var overdueVisits = allSiteVisits.Count(v => DomainStateMachines.IsVisitOverdue(v, now));

        var durations = windowVisits
            .Where(v => v.Status == "Checked-out" && v.ActualDurationMinutes.HasValue)
            .Select(v => v.ActualDurationMinutes!.Value)
            .ToList();
        var avgDuration = durations.Count > 0 ? (int)Math.Round(durations.Average()) : 0;

        var visitorTypes = await _db.VisitorTypes.AsNoTracking().ToListAsync(ct);
        var sites = await _db.Sites.AsNoTracking().ToListAsync(ct);
        var purposes = await _db.VisitPurposes.AsNoTracking().ToListAsync(ct);
        var employees = await _db.Employees.AsNoTracking().ToListAsync(ct);

        var byType = visitorTypes
            .Select(vt => new DistributionItemDto(vt.Id, vt.LabelFr, windowVisits.Count(v => v.VisitorTypeId == vt.Id)))
            .Where(x => x.Count > 0)
            .OrderByDescending(x => x.Count)
            .ToList();

        var bySite = sites
            .Select(s => new DistributionItemDto(s.Id, s.Name, windowVisits.Count(v => v.SiteId == s.Id), s.Code))
            .OrderByDescending(x => x.Count)
            .ToList();

        var byPurpose = purposes
            .Select(p => new DistributionItemDto(p.Id, p.LabelFr, windowVisits.Count(v => v.PurposeId == p.Id)))
            .Where(x => x.Count > 0)
            .OrderByDescending(x => x.Count)
            .ToList();

        var topHosts = employees
            .Select(e => new DistributionItemDto(e.Id, $"{e.FirstName} {e.LastName}", windowVisits.Count(v => v.HostEmployeeId == e.Id)))
            .Where(x => x.Count > 0)
            .OrderByDescending(x => x.Count)
            .Take(10)
            .ToList();

        return new AnalyticsOverviewDto(
            new DashboardKpisDto(
                totalVisitorsToday, currentlyPresent, expectedVisitsToday, pendingCheckIns,
                pendingApprovals, completedVisits, cancelledVisits, openAlerts,
                unreturnedBadges, overdueVisits, avgDuration),
            byType, bySite, byPurpose, topHosts);
    }
}
