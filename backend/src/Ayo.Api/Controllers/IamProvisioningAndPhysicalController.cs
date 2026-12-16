using Ayo.Api.Security;
using Ayo.Application.Iam;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/iam")]
public sealed class IamProvisioningAndPhysicalController : ControllerBase
{
    private readonly IamProvisioningAndPhysicalService _service;

    public IamProvisioningAndPhysicalController(IamProvisioningAndPhysicalService service) => _service = service;

    // --- LOT 6: PROVISIONING & SCIM ---
    [HttpGet("provisioning/scim-tokens")]
    [RequirePermission(PermissionKeys.IamProvisioningManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<IReadOnlyList<object>>> ListScimTokens(CancellationToken ct)
        => Ok(await _service.ListScimTokensAsync(ct));

    [HttpPost("provisioning/scim-tokens")]
    [RequirePermission(PermissionKeys.IamProvisioningManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<CreateScimTokenResponse>> CreateScimToken([FromBody] CreateScimTokenRequest req, CancellationToken ct)
        => Ok(await _service.CreateScimTokenAsync(req, ct));

    [HttpGet("provisioning/connectors")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<IReadOnlyList<ConnectorConfig>>> ListConnectors(CancellationToken ct)
        => Ok(await _service.ListConnectorsAsync(ct));

    [HttpPost("provisioning/connectors")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<ConnectorConfig>> CreateConnector([FromBody] CreateConnectorRequest req, CancellationToken ct)
        => Ok(await _service.CreateConnectorAsync(req, ct));

    [HttpPost("provisioning/connectors/{id}/test")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<IActionResult> TestConnector(string id, CancellationToken ct)
        => Ok(await _service.TestConnectorAsync(id, ct));

    [HttpGet("provisioning/jobs")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<IReadOnlyList<ProvisioningJob>>> ListJobs(CancellationToken ct)
        => Ok(await _service.ListJobsAsync(ct));

    [HttpGet("provisioning/jobs/{id}/logs")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<IReadOnlyList<SyncLog>>> ListJobLogs(string id, CancellationToken ct)
        => Ok(await _service.ListJobLogsAsync(id, ct));

    [HttpPost("provisioning/jobs")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<ProvisioningJob>> TriggerJob([FromBody] TriggerProvisioningJobRequest req, CancellationToken ct)
        => Ok(await _service.TriggerJobAsync(req, ct));

    [HttpPost("provisioning/jobs/{id}/retry")]
    [RequirePermission(PermissionKeys.IamProvisioningManage)]
    public async Task<ActionResult<ProvisioningJob>> RetryJob(string id, CancellationToken ct)
        => Ok(await _service.RetryJobAsync(id, ct));

    // --- LOT 7: PHYSICAL ACCESS UNIFICATION ---
    [HttpGet("physical-access/points")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SitesView)]
    public async Task<ActionResult<IReadOnlyList<AccessPoint>>> ListAccessPoints(CancellationToken ct)
        => Ok(await _service.ListAccessPointsAsync(ct));

    [HttpPost("physical-access/points")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SitesManage)]
    public async Task<ActionResult<AccessPoint>> CreateAccessPoint([FromBody] CreateAccessPointRequest req, CancellationToken ct)
        => Ok(await _service.CreateAccessPointAsync(req, ct));

    [HttpGet("physical-access/grants")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SecurityView)]
    public async Task<ActionResult<IReadOnlyList<PhysicalAccessGrant>>> ListGrants(CancellationToken ct)
        => Ok(await _service.ListPhysicalGrantsAsync(ct));

    [HttpPost("physical-access/grants")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SecurityView)]
    public async Task<ActionResult<PhysicalAccessGrant>> Grant([FromBody] CreatePhysicalGrantRequest req, CancellationToken ct)
        => Ok(await _service.GrantPhysicalAccessAsync(req, ct));

    [HttpPost("physical-access/grants/{id}/revoke")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SecurityView)]
    public async Task<IActionResult> RevokeGrant(string id, CancellationToken ct)
    {
        await _service.RevokePhysicalGrantAsync(id, ct);
        return NoContent();
    }

    [HttpPost("physical-access/evaluate")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SecurityView)]
    public async Task<ActionResult<PhysicalAccessEvent>> Evaluate([FromBody] SimulatePhysicalAccessRequest req, CancellationToken ct)
        => Ok(await _service.EvaluatePhysicalAccessAsync(req, ct));

    [HttpGet("physical-access/events")]
    [RequirePermission(PermissionKeys.IamPhysicalManage, PermissionKeys.SecurityView)]
    public async Task<ActionResult<IReadOnlyList<PhysicalAccessEvent>>> ListEvents(CancellationToken ct)
        => Ok(await _service.ListPhysicalEventsAsync(ct));
}
