using Ayo.Domain.Entities;

namespace Ayo.Domain.StateMachines;

public readonly record struct TransitionResult(bool Ok, string? Reason = null)
{
    public static TransitionResult Success() => new(true, null);
    public static TransitionResult Fail(string reason) => new(false, reason);
}

public static class DomainStateMachines
{
    private static readonly Dictionary<string, string[]> VisitTransitions = new(StringComparer.Ordinal)
    {
        ["Scheduled"] = ["Pending Approval", "Approved", "Checked-in", "Cancelled", "Expired", "No-show", "Rejected"],
        ["Pending Approval"] = ["Approved", "Rejected", "Cancelled", "Expired"],
        ["Approved"] = ["Checked-in", "Cancelled", "Expired", "No-show"],
        ["Checked-in"] = ["Checked-out"],
        ["Checked-out"] = ["Checked-in"],
        ["Rejected"] = [],
        ["Cancelled"] = [],
        ["Expired"] = [],
        ["No-show"] = [],
    };

    private static readonly Dictionary<string, string[]> InvitationTransitions = new(StringComparer.Ordinal)
    {
        ["Draft"] = ["Pending Approval", "Approved", "Prepared", "Cancelled"],
        ["Pending Approval"] = ["Approved", "Rejected", "Cancelled", "Expired"],
        ["Approved"] = ["Prepared", "Used", "Cancelled", "Expired"],
        ["Prepared"] = ["Used", "Cancelled", "Expired"],
        ["Used"] = [],
        ["Rejected"] = [],
        ["Cancelled"] = [],
        ["Expired"] = [],
    };

    private static readonly Dictionary<string, string[]> BadgeTransitions = new(StringComparer.Ordinal)
    {
        ["Available"] = ["Assigned", "Lost", "Damaged", "Disabled", "Under Maintenance"],
        ["Assigned"] = ["Available", "Lost", "Damaged", "Disabled"],
        ["Lost"] = ["Available", "Disabled"],
        ["Damaged"] = ["Under Maintenance", "Disabled", "Available"],
        ["Disabled"] = ["Available", "Under Maintenance"],
        ["Under Maintenance"] = ["Available", "Disabled"],
    };

    private static readonly Dictionary<string, string[]> IncidentTransitions = new(StringComparer.Ordinal)
    {
        ["Open"] = ["Under Review", "In Progress", "Resolved", "Closed"],
        ["Under Review"] = ["In Progress", "Resolved", "Closed"],
        ["In Progress"] = ["Resolved", "Closed"],
        ["Resolved"] = ["Closed", "In Progress"],
        ["Closed"] = [],
    };

    public static TransitionResult CanTransitionVisit(string from, string to, bool allowCorrection = false)
    {
        if (from == to) return TransitionResult.Fail("Status is already set to target value.");
        if (from == "Checked-out" && to == "Checked-in" && !allowCorrection)
            return TransitionResult.Fail("A completed visit cannot become active again without an explicit correction action.");
        if (!VisitTransitions.TryGetValue(from, out var allowed) || !allowed.Contains(to))
            return TransitionResult.Fail($"Transition from \"{from}\" to \"{to}\" is not permitted.");
        return TransitionResult.Success();
    }

    public static TransitionResult CanTransitionInvitation(string from, string to)
    {
        if (from == to) return TransitionResult.Fail("Invitation already has this status.");
        if (!InvitationTransitions.TryGetValue(from, out var allowed) || !allowed.Contains(to))
            return TransitionResult.Fail($"Invitation transition \"{from}\" -> \"{to}\" is not permitted.");
        return TransitionResult.Success();
    }

    public static TransitionResult CanTransitionBadge(string from, string to)
    {
        if (from == to) return TransitionResult.Fail("Badge already has this status.");
        if (!BadgeTransitions.TryGetValue(from, out var allowed) || !allowed.Contains(to))
            return TransitionResult.Fail($"Badge transition \"{from}\" -> \"{to}\" is not permitted.");
        return TransitionResult.Success();
    }

    public static TransitionResult CanTransitionIncident(string from, string to)
    {
        if (from == to) return TransitionResult.Fail("Incident already has this status.");
        if (!IncidentTransitions.TryGetValue(from, out var allowed) || !allowed.Contains(to))
            return TransitionResult.Fail($"Incident transition \"{from}\" -> \"{to}\" is not permitted.");
        return TransitionResult.Success();
    }

    public static int CalculateDurationMinutes(DateTimeOffset start, DateTimeOffset end)
    {
        var diff = end - start;
        return Math.Max(0, (int)Math.Round(diff.TotalMinutes, MidpointRounding.AwayFromZero));
    }

    public static bool IsVisitOverdue(Visit visit, DateTimeOffset nowUtc)
    {
        if (visit.Status != "Checked-in" || visit.ActualCheckInAt is null) return false;
        return CalculateDurationMinutes(visit.ActualCheckInAt.Value, nowUtc) > visit.ExpectedDurationMinutes;
    }

    public static AccessRestriction? FindActiveRestriction(
        string visitorId,
        string siteId,
        IEnumerable<AccessRestriction> restrictions,
        string referenceDateYmd)
    {
        return restrictions.FirstOrDefault(r =>
            r.Active &&
            r.VisitorId == visitorId &&
            (r.Scope == "All Sites" || r.SiteId == siteId) &&
            string.CompareOrdinal(r.StartDate, referenceDateYmd) <= 0 &&
            (string.IsNullOrEmpty(r.EndDate) || string.CompareOrdinal(r.EndDate, referenceDateYmd) >= 0));
    }
}
