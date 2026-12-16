using Ayo.Api.Security;
using Ayo.Application.Common;
using Ayo.Application.Visits;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/visits")]
public sealed class VisitsController : ControllerBase
{
    private readonly VisitAndCheckInService _service;

    public VisitsController(VisitAndCheckInService service) => _service = service;

    [HttpGet]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<ActionResult<PagedResult<Visit>>> List(
        [FromQuery] string? siteId, [FromQuery] string? status, [FromQuery] string? q,
        [FromQuery] string? date, [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default)
        => Ok(await _service.ListAsync(siteId, status, q, date, page, pageSize, ct));

    [HttpGet("{id}")]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<ActionResult<Visit>> GetById(string id, CancellationToken ct)
        => Ok(await _service.GetByIdAsync(id, ct));

    [HttpPost("walk-in")]
    [RequirePermission(PermissionKeys.VisitsCreate)]
    public async Task<ActionResult<Visit>> CreateWalkIn([FromBody] CreateWalkInRequest request, CancellationToken ct)
        => Ok(await _service.CreateWalkInAsync(request, ct));

    [HttpPost("{id}/check-in")]
    [RequirePermission(PermissionKeys.VisitsCheckin)]
    public async Task<ActionResult<Visit>> CheckIn(string id, [FromBody] PerformCheckInRequest request, CancellationToken ct)
        => Ok(await _service.PerformCheckInAsync(id, request, ct));

    [HttpPost("{id}/check-out")]
    [RequirePermission(PermissionKeys.VisitsCheckout)]
    public async Task<ActionResult<Visit>> CheckOut(string id, [FromBody] PerformCheckOutRequest request, CancellationToken ct)
        => Ok(await _service.PerformCheckOutAsync(id, request, ct));

    [HttpPost("{id}/correct-checkout")]
    [RequirePermission(PermissionKeys.VisitsCheckin)]
    public async Task<ActionResult<Visit>> CorrectCheckOut(string id, [FromBody] CorrectCheckOutRequest request, CancellationToken ct)
        => Ok(await _service.CorrectCheckOutErrorAsync(id, request, ct));

    [HttpPost("{id}/extend")]
    [RequirePermission(PermissionKeys.VisitsCheckin)]
    public async Task<ActionResult<Visit>> Extend(string id, [FromBody] ExtendVisitRequest request, CancellationToken ct)
        => Ok(await _service.ExtendDurationAsync(id, request, ct));

    [HttpPost("{id}/cancel")]
    [RequirePermission(PermissionKeys.VisitsCreate)]
    public async Task<ActionResult<Visit>> Cancel(string id, [FromBody] CancelVisitRequest request, CancellationToken ct)
        => Ok(await _service.CancelAsync(id, request, ct));

    [HttpPost("{id}/notify-host")]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<IActionResult> NotifyHost(string id, CancellationToken ct)
    {
        await _service.NotifyHostAsync(id, ct);
        return NoContent();
    }
}
