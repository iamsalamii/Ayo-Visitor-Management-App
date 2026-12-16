using Ayo.Api.Security;
using Ayo.Application.Common;
using Ayo.Application.Security;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1")]
public sealed class SecurityAndNotificationsController : ControllerBase
{
    private readonly SecurityAndNotificationsService _service;
    public SecurityAndNotificationsController(SecurityAndNotificationsService service) => _service = service;

    [HttpGet("restrictions")]
    [RequirePermission(PermissionKeys.SecurityView)]
    public async Task<ActionResult<IReadOnlyList<AccessRestriction>>> ListRestrictions(CancellationToken ct)
        => Ok(await _service.ListRestrictionsAsync(ct));

    [HttpPost("restrictions")]
    [RequirePermission(PermissionKeys.IncidentsManage)]
    public async Task<ActionResult<AccessRestriction>> CreateRestriction([FromBody] CreateRestrictionRequest request, CancellationToken ct)
        => Ok(await _service.CreateRestrictionAsync(request, ct));

    [HttpPost("restrictions/{id}/toggle")]
    [RequirePermission(PermissionKeys.IncidentsManage)]
    public async Task<ActionResult<AccessRestriction>> ToggleRestriction(string id, CancellationToken ct)
        => Ok(await _service.ToggleRestrictionAsync(id, ct));

    [HttpGet("incidents")]
    [RequirePermission(PermissionKeys.SecurityView)]
    public async Task<ActionResult<IReadOnlyList<Incident>>> ListIncidents([FromQuery] string? siteId, CancellationToken ct)
        => Ok(await _service.ListIncidentsAsync(siteId, ct));

    [HttpPost("incidents")]
    [RequirePermission(PermissionKeys.IncidentsManage)]
    public async Task<ActionResult<Incident>> CreateIncident([FromBody] CreateIncidentRequest request, CancellationToken ct)
        => Ok(await _service.CreateIncidentAsync(request, ct));

    [HttpPost("incidents/{id}/transition")]
    [RequirePermission(PermissionKeys.IncidentsManage)]
    public async Task<ActionResult<Incident>> TransitionIncident(string id, [FromBody] TransitionIncidentRequest request, CancellationToken ct)
        => Ok(await _service.TransitionIncidentAsync(id, request, ct));

    [HttpGet("security/roll-call")]
    [RequirePermission(PermissionKeys.SecurityView)]
    public async Task<ActionResult<IReadOnlyList<Visit>>> GetRollCall([FromQuery] string? siteId, CancellationToken ct)
        => Ok(await _service.GetEmergencyRollCallAsync(siteId, ct));

    [HttpGet("activity-logs")]
    [RequirePermission(PermissionKeys.SecurityView)]
    public async Task<ActionResult<PagedResult<ActivityLog>>> ListActivityLogs(
        [FromQuery] string? siteId, [FromQuery] int page = 1, [FromQuery] int pageSize = 50, CancellationToken ct = default)
        => Ok(await _service.ListActivityLogsAsync(siteId, page, pageSize, ct));

    [HttpGet("activity-logs/export")]
    [RequirePermission(PermissionKeys.SecurityView)]
    public async Task<IActionResult> ExportActivityLogs([FromQuery] string? siteId, CancellationToken ct = default)
    {
        var logs = await _service.ListActivityLogsAsync(siteId, 1, 500, ct);
        var sb = new System.Text.StringBuilder();
        sb.AppendLine("Timestamp,Action,EntityType,EntityId,ActorName,ActorRole,Outcome,Details");
        static string Esc(string? s)
        {
            var v = s ?? string.Empty;
            if (v.Length > 0 && (v[0] == '=' || v[0] == '+' || v[0] == '-' || v[0] == '@'))
                v = "'" + v;
            return $"\"{v.Replace("\"", "\"\"")}\"";
        }
        foreach (var l in logs.Items)
            sb.AppendLine($"{Esc(l.Timestamp.ToString("O"))},{Esc(l.Action)},{Esc(l.EntityType)},{Esc(l.EntityId)},{Esc(l.ActorName)},{Esc(l.ActorRole)},{Esc(l.Outcome)},{Esc(l.Details)}");
        return File(System.Text.Encoding.UTF8.GetBytes(sb.ToString()), "text/csv", "ayo-audit-logs.csv");
    }

    [HttpGet("notifications")]
    [RequirePermission()]
    public async Task<ActionResult<IReadOnlyList<NotificationItem>>> ListNotifications(CancellationToken ct)
        => Ok(await _service.ListNotificationsAsync(ct));

    [HttpPatch("notifications/{id}/read")]
    [RequirePermission()]
    public async Task<IActionResult> MarkRead(string id, [FromBody] bool read, CancellationToken ct)
    {
        await _service.MarkNotificationReadAsync(id, read, ct);
        return NoContent();
    }

    [HttpPost("notifications/read-all")]
    [RequirePermission()]
    public async Task<IActionResult> MarkAllRead(CancellationToken ct)
    {
        await _service.MarkAllNotificationsReadAsync(ct);
        return NoContent();
    }

    [HttpGet("notifications/preferences")]
    [RequirePermission()]
    public async Task<ActionResult<NotificationPreferences>> GetPreferences(CancellationToken ct)
        => Ok(await _service.GetNotificationPreferencesAsync(ct));

    [HttpPut("notifications/preferences")]
    [RequirePermission()]
    public async Task<ActionResult<NotificationPreferences>> UpdatePreferences([FromBody] NotificationPreferences patch, CancellationToken ct)
        => Ok(await _service.UpdateNotificationPreferencesAsync(patch, ct));
}
