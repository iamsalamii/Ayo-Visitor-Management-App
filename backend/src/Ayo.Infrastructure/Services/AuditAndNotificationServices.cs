using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;

namespace Ayo.Infrastructure.Services;

public sealed class AuditService : IAuditService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IClock _clock;

    public AuditService(IAppDbContext db, ITenantContext tenant, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _clock = clock;
    }

    public void Record(
        string organizationId,
        string action,
        string entityType,
        string entityId,
        string details,
        string? siteId = null,
        string outcome = "Success",
        string? actorNameOverride = null,
        string? actorRoleOverride = null)
    {
        _db.ActivityLogs.Add(new ActivityLog
        {
            Id = $"log-{Guid.NewGuid():N}",
            OrganizationId = organizationId,
            Timestamp = _clock.UtcNow,
            ActorUserId = _tenant.UserId,
            ActorName = actorNameOverride ?? _tenant.ActorName ?? "System",
            ActorRole = actorRoleOverride ?? _tenant.ActorRole ?? "System",
            SiteId = siteId,
            Action = action,
            EntityType = entityType,
            EntityId = entityId,
            Details = details,
            Outcome = outcome
        });
    }
}

public sealed class NotificationService : INotificationService
{
    private readonly IAppDbContext _db;
    private readonly IClock _clock;

    public NotificationService(IAppDbContext db, IClock clock)
    {
        _db = db;
        _clock = clock;
    }

    public void Enqueue(
        string organizationId,
        string category,
        string title,
        string message,
        string? siteId = null,
        string? entityType = null,
        string? entityId = null,
        string? targetRoute = null,
        string? recipientUserId = null)
    {
        _db.Notifications.Add(new NotificationItem
        {
            Id = $"ntf-{Guid.NewGuid():N}",
            OrganizationId = organizationId,
            RecipientUserId = recipientUserId,
            Category = category,
            Title = title,
            Message = message,
            SiteId = siteId,
            EntityType = entityType,
            EntityId = entityId,
            TargetRoute = targetRoute,
            Read = false,
            CreatedAt = _clock.UtcNow
        });
    }
}
