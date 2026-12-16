using Ayo.Api.Security;
using Ayo.Application.Iam;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/iam/authorization")]
public sealed class IamAuthorizationController : ControllerBase
{
    private readonly AuthorizationEngineService _service;

    public IamAuthorizationController(AuthorizationEngineService service) => _service = service;

    [HttpGet("groups")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IReadOnlyList<IamGroup>>> ListGroups(CancellationToken ct)
        => Ok(await _service.ListGroupsAsync(ct));

    [HttpPost("groups")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IamGroup>> CreateGroup([FromBody] CreateGroupRequest req, CancellationToken ct)
        => Ok(await _service.CreateGroupAsync(req, ct));

    [HttpPost("groups/{groupId}/members")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<IActionResult> AddGroupMember(string groupId, [FromBody] AddGroupMemberRequest req, CancellationToken ct)
    {
        await _service.AddGroupMemberAsync(groupId, req, ct);
        return NoContent();
    }

    [HttpPut("groups/{groupId}/roles/{roleId}")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<IActionResult> AssignRoleToGroup(string groupId, string roleId, CancellationToken ct)
    {
        await _service.AssignRoleToGroupAsync(groupId, roleId, ct);
        return NoContent();
    }

    [HttpPost("users/{userId}/roles")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IamUserRole>> AssignRoleToUser(string userId, [FromBody] AssignRoleRequest req, CancellationToken ct)
        => Ok(await _service.AssignRoleToUserAsync(userId, req, ct));

    [HttpGet("resources")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IReadOnlyList<ResourceDefinition>>> ListResources(CancellationToken ct)
        => Ok(await _service.ListResourcesAsync(ct));

    [HttpPost("resources")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<ResourceDefinition>> CreateResource([FromBody] CreateResourceRequest req, CancellationToken ct)
        => Ok(await _service.CreateResourceAsync(req, ct));

    [HttpGet("actions")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IReadOnlyList<ActionDefinition>>> ListActions(CancellationToken ct)
        => Ok(await _service.ListActionsAsync(ct));

    [HttpPost("actions")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<ActionDefinition>> CreateAction([FromBody] CreateActionRequest req, CancellationToken ct)
        => Ok(await _service.CreateActionAsync(req, ct));

    [HttpGet("policies")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IReadOnlyList<AccessPolicy>>> ListPolicies(CancellationToken ct)
        => Ok(await _service.ListPoliciesAsync(ct));

    [HttpPost("policies")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<AccessPolicy>> CreatePolicy([FromBody] CreatePolicyRequest req, CancellationToken ct)
        => Ok(await _service.CreatePolicyAsync(req, ct));

    [HttpPost("policies/{id}/toggle")]
    [RequirePermission(PermissionKeys.IamAuthorizationManage, PermissionKeys.RolesManage)]
    public async Task<ActionResult<AccessPolicy>> TogglePolicy(string id, CancellationToken ct)
        => Ok(await _service.TogglePolicyAsync(id, ct));

    [HttpPost("evaluate")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<AuthorizationDecisionDto>> Evaluate([FromBody] EvaluateAccessRequest req, CancellationToken ct)
        => Ok(await _service.EvaluateAccessAsync(req, persistLog: true, ct));

    [HttpGet("decisions")]
    [RequirePermission(PermissionKeys.IamAuthorizationView, PermissionKeys.RolesManage)]
    public async Task<ActionResult<IReadOnlyList<PolicyDecisionLog>>> ListDecisions(CancellationToken ct)
        => Ok(await _service.ListDecisionLogsAsync(ct));
}
