using Ayo.Api.Security;
using Ayo.Application.Badges;
using Ayo.Application.Locations;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/badges")]
public sealed class BadgesController : ControllerBase
{
    private readonly BadgeService _service;
    public BadgesController(BadgeService service) => _service = service;

    [HttpGet]
    [RequirePermission(PermissionKeys.BadgesAssign, PermissionKeys.BadgesManage)]
    public async Task<ActionResult<IReadOnlyList<Badge>>> List([FromQuery] string? siteId, [FromQuery] string? status, CancellationToken ct)
        => Ok(await _service.ListAsync(siteId, status, ct));

    [HttpPost]
    [RequirePermission(PermissionKeys.BadgesManage)]
    public async Task<ActionResult<Badge>> Create([FromBody] CreateBadgeRequest request, CancellationToken ct)
        => Ok(await _service.CreateAsync(request, ct));

    [HttpPatch("{id}/status")]
    [RequirePermission(PermissionKeys.BadgesAssign, PermissionKeys.BadgesManage)]
    public async Task<ActionResult<Badge>> UpdateStatus(string id, [FromBody] UpdateBadgeStatusRequest request, CancellationToken ct)
        => Ok(await _service.UpdateStatusAsync(id, request, ct));

    [HttpGet("templates")]
    [RequirePermission(PermissionKeys.BadgesAssign, PermissionKeys.BadgesManage)]
    public async Task<ActionResult<List<BadgeTemplate>>> ListTemplates(CancellationToken ct)
        => Ok(await _service.ListTemplatesAsync(ct));

    [HttpPut("templates/{id}")]
    [RequirePermission(PermissionKeys.BadgesManage)]
    public async Task<ActionResult<BadgeTemplate>> UpdateTemplate(string id, [FromBody] BadgeTemplate patch, CancellationToken ct)
        => Ok(await _service.UpdateTemplateAsync(id, patch, ct));
}

[ApiController]
[Route("api/v1")]
public sealed class LocationsAndPeopleController : ControllerBase
{
    private readonly LocationAndPeopleService _service;
    public LocationsAndPeopleController(LocationAndPeopleService service) => _service = service;

    [HttpGet("sites")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<IReadOnlyList<Site>>> ListSites(CancellationToken ct) => Ok(await _service.ListSitesAsync(ct));

    [HttpPost("sites")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<Site>> CreateSite([FromBody] Site input, CancellationToken ct) => Ok(await _service.CreateSiteAsync(input, ct));

    [HttpPut("sites/{id}")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<Site>> UpdateSite(string id, [FromBody] Site patch, CancellationToken ct) => Ok(await _service.UpdateSiteAsync(id, patch, ct));

    [HttpDelete("sites/{id}")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<IActionResult> DeleteSite(string id, CancellationToken ct) { await _service.DeleteSiteAsync(id, ct); return NoContent(); }

    [HttpGet("buildings")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<List<Building>>> ListBuildings([FromQuery] string? siteId, CancellationToken ct) => Ok(await _service.ListBuildingsAsync(siteId, ct));

    [HttpPost("buildings")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<Building>> CreateBuilding([FromBody] Building input, CancellationToken ct) => Ok(await _service.CreateBuildingAsync(input, ct));

    [HttpDelete("buildings/{id}")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<IActionResult> DeleteBuilding(string id, CancellationToken ct) { await _service.DeleteBuildingAsync(id, ct); return NoContent(); }

    [HttpGet("floors")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<List<Floor>>> ListFloors(CancellationToken ct) => Ok(await _service.ListFloorsAsync(ct));

    [HttpPost("floors")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<Floor>> CreateFloor([FromBody] Floor input, CancellationToken ct) => Ok(await _service.CreateFloorAsync(input, ct));

    [HttpGet("zones")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<List<Zone>>> ListZones(CancellationToken ct) => Ok(await _service.ListZonesAsync(ct));

    [HttpPost("zones")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<Zone>> CreateZone([FromBody] Zone input, CancellationToken ct) => Ok(await _service.CreateZoneAsync(input, ct));

    [HttpGet("reception-desks")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<List<ReceptionDesk>>> ListDesks(CancellationToken ct) => Ok(await _service.ListDesksAsync(ct));

    [HttpPost("reception-desks")]
    [RequirePermission(PermissionKeys.SitesManage)]
    public async Task<ActionResult<ReceptionDesk>> CreateDesk([FromBody] ReceptionDesk input, CancellationToken ct) => Ok(await _service.CreateDeskAsync(input, ct));

    [HttpGet("departments")]
    [RequirePermission(PermissionKeys.SitesView)]
    public async Task<ActionResult<List<Department>>> ListDepartments(CancellationToken ct) => Ok(await _service.ListDepartmentsAsync(ct));

    [HttpGet("employees")]
    [RequirePermission(PermissionKeys.VisitsView)]
    public async Task<ActionResult<List<Employee>>> ListEmployees([FromQuery] string? siteId, CancellationToken ct) => Ok(await _service.ListEmployeesAsync(siteId, ct));

    [HttpPost("employees")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<Employee>> CreateEmployee([FromBody] Employee input, CancellationToken ct) => Ok(await _service.CreateEmployeeAsync(input, ct));

    [HttpPut("employees/{id}")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<Employee>> UpdateEmployee(string id, [FromBody] Employee patch, CancellationToken ct) => Ok(await _service.UpdateEmployeeAsync(id, patch, ct));
}
