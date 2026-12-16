using Ayo.Api.Security;
using Ayo.Application.Common;
using Ayo.Application.Visitors;
using Ayo.Domain.Permissions;
using FluentValidation;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/visitors")]
public sealed class VisitorsController : ControllerBase
{
    private readonly VisitorService _service;

    public VisitorsController(VisitorService service) => _service = service;

    [HttpGet]
    [RequirePermission(PermissionKeys.VisitorsView)]
    public async Task<ActionResult<PagedResult<VisitorDto>>> List(
        [FromQuery] string? q, [FromQuery] string? status, [FromQuery] string? visitorTypeId,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 25, CancellationToken ct = default)
        => Ok(await _service.ListAsync(q, status, visitorTypeId, page, pageSize, ct));

    [HttpGet("{id}")]
    [RequirePermission(PermissionKeys.VisitorsView)]
    public async Task<ActionResult<VisitorDto>> GetById(string id, CancellationToken ct)
        => Ok(await _service.GetByIdAsync(id, ct));

    [HttpPost]
    [RequirePermission(PermissionKeys.VisitorsCreate)]
    public async Task<ActionResult<VisitorDto>> Create(
        [FromBody] CreateVisitorRequest request,
        [FromServices] IValidator<CreateVisitorRequest> validator,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);
        var created = await _service.CreateAsync(request, ct);
        return CreatedAtAction(nameof(GetById), new { id = created.Id }, created);
    }

    [HttpPut("{id}")]
    [RequirePermission(PermissionKeys.VisitorsUpdate)]
    public async Task<ActionResult<VisitorDto>> Update(string id, [FromBody] UpdateVisitorRequest request, CancellationToken ct)
        => Ok(await _service.UpdateAsync(id, request, ct));

    [HttpPost("{id}/archive")]
    [RequirePermission(PermissionKeys.VisitorsArchive)]
    public async Task<IActionResult> Archive(string id, CancellationToken ct)
    {
        await _service.ArchiveAsync(id, ct);
        return NoContent();
    }

    [HttpPost("{id}/notes")]
    [RequirePermission(PermissionKeys.VisitorsUpdate)]
    public async Task<ActionResult<VisitorNoteDto>> AddNote(string id, [FromBody] AddVisitorNoteRequest request, CancellationToken ct)
        => Ok(await _service.AddNoteAsync(id, request, ct));
}
