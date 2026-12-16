using Ayo.Api.Security;
using Ayo.Application.Common;
using Ayo.Application.Invitations;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/invitations")]
public sealed class InvitationsController : ControllerBase
{
    private readonly InvitationAndApprovalService _service;
    public InvitationsController(InvitationAndApprovalService service) => _service = service;

    [HttpGet]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<ActionResult<PagedResult<Invitation>>> List(
        [FromQuery] string? siteId, [FromQuery] string? status,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default)
        => Ok(await _service.ListInvitationsAsync(siteId, status, page, pageSize, ct));

    [HttpGet("{id}")]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<ActionResult<Invitation>> GetById(string id, CancellationToken ct)
        => Ok(await _service.GetInvitationAsync(id, ct));

    [HttpPost]
    [RequirePermission(PermissionKeys.InvitationsCreate)]
    public async Task<ActionResult<CreateInvitationResult>> Create([FromBody] CreateInvitationRequest request, CancellationToken ct)
        => Ok(await _service.CreateAsync(request, ct));

    [HttpPost("{id}/cancel")]
    [RequirePermission(PermissionKeys.InvitationsCancel)]
    public async Task<IActionResult> Cancel(string id, CancellationToken ct)
    {
        await _service.CancelInvitationAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id}/duplicate")]
    [RequirePermission(PermissionKeys.InvitationsCreate)]
    public async Task<ActionResult<CreateInvitationResult>> Duplicate(string id, CancellationToken ct)
        => Ok(await _service.DuplicateInvitationAsync(id, ct));
}

[ApiController]
[Route("api/v1/approvals")]
public sealed class ApprovalsController : ControllerBase
{
    private readonly InvitationAndApprovalService _service;
    public ApprovalsController(InvitationAndApprovalService service) => _service = service;

    [HttpGet]
    [RequirePermission(PermissionKeys.VisitsApprove)]
    public async Task<ActionResult<IReadOnlyList<Approval>>> List([FromQuery] string? siteId, [FromQuery] string? status, CancellationToken ct)
        => Ok(await _service.ListApprovalsAsync(siteId, status, ct));

    [HttpPost("{id}/decide")]
    [RequirePermission(PermissionKeys.VisitsApprove, PermissionKeys.VisitsReject)]
    public async Task<ActionResult<Approval>> Decide(string id, [FromBody] DecideApprovalRequest request, CancellationToken ct)
        => Ok(await _service.DecideApprovalAsync(id, request, ct));
}
