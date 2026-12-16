using Ayo.Api.Security;
using Ayo.Application.Admin;
using Ayo.Application.Analytics;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/analytics")]
public sealed class AnalyticsController : ControllerBase
{
    private readonly AnalyticsService _service;
    public AnalyticsController(AnalyticsService service) => _service = service;

    [HttpGet("overview")]
    [RequirePermission(PermissionKeys.ReportsView, PermissionKeys.VisitsView)]
    public async Task<ActionResult<AnalyticsOverviewDto>> GetOverview(
        [FromQuery] string? siteId, [FromQuery] int daysWindow = 30, CancellationToken ct = default)
        => Ok(await _service.GetOverviewAsync(siteId, daysWindow, ct));
}

[ApiController]
[Route("api/v1")]
public sealed class AdminController : ControllerBase
{
    private readonly AdminService _service;
    public AdminController(AdminService service) => _service = service;

    [HttpGet("settings/company")]
    [RequirePermission()]
    public async Task<ActionResult<CompanySettings>> GetCompanySettings(CancellationToken ct) => Ok(await _service.GetCompanySettingsAsync(ct));

    [HttpPut("settings/company")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<CompanySettings>> UpdateCompanySettings([FromBody] CompanySettings patch, CancellationToken ct) => Ok(await _service.UpdateCompanySettingsAsync(patch, ct));

    [HttpGet("settings/privacy")]
    [RequirePermission()]
    public async Task<ActionResult<PrivacySettings>> GetPrivacySettings(CancellationToken ct) => Ok(await _service.GetPrivacySettingsAsync(ct));

    [HttpPut("settings/privacy")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<PrivacySettings>> UpdatePrivacySettings([FromBody] PrivacySettings patch, CancellationToken ct) => Ok(await _service.UpdatePrivacySettingsAsync(patch, ct));

    [HttpGet("settings/visitor-types")]
    [RequirePermission()]
    public async Task<ActionResult<List<VisitorType>>> ListVisitorTypes(CancellationToken ct) => Ok(await _service.ListVisitorTypesAsync(ct));

    [HttpPost("settings/visitor-types")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<VisitorType>> CreateVisitorType([FromBody] VisitorType input, CancellationToken ct) => Ok(await _service.CreateVisitorTypeAsync(input, ct));

    [HttpPut("settings/visitor-types/{id}")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<VisitorType>> UpdateVisitorType(string id, [FromBody] VisitorType patch, CancellationToken ct) => Ok(await _service.UpdateVisitorTypeAsync(id, patch, ct));

    [HttpGet("settings/visit-purposes")]
    [RequirePermission()]
    public async Task<ActionResult<List<VisitPurpose>>> ListVisitPurposes(CancellationToken ct) => Ok(await _service.ListVisitPurposesAsync(ct));

    [HttpPost("settings/visit-purposes")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<VisitPurpose>> CreateVisitPurpose([FromBody] VisitPurpose input, CancellationToken ct) => Ok(await _service.CreateVisitPurposeAsync(input, ct));

    [HttpPut("settings/visit-purposes/{id}")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<VisitPurpose>> UpdateVisitPurpose(string id, [FromBody] VisitPurpose patch, CancellationToken ct) => Ok(await _service.UpdateVisitPurposeAsync(id, patch, ct));

    [HttpGet("settings/workflows")]
    [RequirePermission()]
    public async Task<ActionResult<List<WorkflowConfig>>> ListWorkflows(CancellationToken ct) => Ok(await _service.ListWorkflowsAsync(ct));

    [HttpPut("settings/workflows/{id}")]
    [RequirePermission(PermissionKeys.SettingsManage)]
    public async Task<ActionResult<WorkflowConfig>> UpdateWorkflow(string id, [FromBody] WorkflowConfig patch, CancellationToken ct) => Ok(await _service.UpdateWorkflowAsync(id, patch, ct));

    [HttpGet("users")]
    [RequirePermission(PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<object>>> ListUsers(CancellationToken ct) => Ok(await _service.ListUsersAsync(ct));

    [HttpPost("users")]
    [RequirePermission(PermissionKeys.UsersManage)]
    public async Task<ActionResult<object>> CreateUser([FromBody] CreateUserRequest req, CancellationToken ct) => Ok(await _service.CreateUserAsync(req, ct));

    [HttpPut("users/{id}")]
    [RequirePermission(PermissionKeys.UsersManage)]
    public async Task<IActionResult> UpdateUser(string id, [FromBody] UpdateUserRequest req, CancellationToken ct) { await _service.UpdateUserAsync(id, req, ct); return NoContent(); }

    [HttpGet("roles")]
    [RequirePermission(PermissionKeys.RolesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<RoleDto>>> ListRoles(CancellationToken ct) => Ok(await _service.ListRolesAsync(ct));

    [HttpPut("roles/{id}/permissions/{permissionKey}")]
    [RequirePermission(PermissionKeys.RolesManage)]
    public async Task<IActionResult> TogglePermission(string id, string permissionKey, CancellationToken ct)
    {
        await _service.ToggleRolePermissionAsync(id, permissionKey, ct);
        return NoContent();
    }
}
