using Ayo.Api.Security;
using Ayo.Application.Iam;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/iam")]
public sealed class IamAppsAndGovernanceController : ControllerBase
{
    private readonly IamAppsAndGovernanceService _service;

    public IamAppsAndGovernanceController(IamAppsAndGovernanceService service) => _service = service;

    // --- LOT 4: APPLICATIONS ---
    [HttpGet("applications")]
    [RequirePermission(PermissionKeys.IamAppsManage, PermissionKeys.IamGovernanceView, PermissionKeys.IamAuthorizationView)]
    public async Task<ActionResult<IReadOnlyList<ConnectedApplication>>> ListApps(CancellationToken ct)
        => Ok(await _service.ListApplicationsAsync(ct));

    [HttpPost("applications")]
    [RequirePermission(PermissionKeys.IamAppsManage)]
    public async Task<ActionResult<ConnectedApplication>> CreateApp([FromBody] CreateApplicationRequest req, CancellationToken ct)
        => Ok(await _service.CreateApplicationAsync(req, ct));

    [HttpPost("applications/{appId}/entitlements")]
    [RequirePermission(PermissionKeys.IamAppsManage)]
    public async Task<ActionResult<ApplicationEntitlement>> AddEntitlement(string appId, [FromBody] CreateEntitlementRequest req, CancellationToken ct)
        => Ok(await _service.AddEntitlementAsync(appId, req, ct));

    [HttpGet("entitlements/grants")]
    [RequirePermission(PermissionKeys.IamGovernanceView, PermissionKeys.IamAppsManage)]
    public async Task<ActionResult<IReadOnlyList<IdentityEntitlement>>> ListGrants([FromQuery] string? identityId, CancellationToken ct)
        => Ok(await _service.ListIdentityEntitlementsAsync(identityId, ct));

    // --- LOT 5: GOVERNANCE (IGA & SOD) ---
    [HttpGet("governance/sod")]
    [RequirePermission(PermissionKeys.IamGovernanceView, PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<IReadOnlyList<SoDConstraint>>> ListSoD(CancellationToken ct)
        => Ok(await _service.ListSoDConstraintsAsync(ct));

    [HttpPost("governance/sod")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<SoDConstraint>> CreateSoD([FromBody] CreateSoDConstraintRequest req, CancellationToken ct)
        => Ok(await _service.CreateSoDConstraintAsync(req, ct));

    [HttpGet("governance/requests")]
    [RequirePermission(PermissionKeys.IamGovernanceView, PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<IReadOnlyList<AccessRequest>>> ListRequests(CancellationToken ct)
        => Ok(await _service.ListAccessRequestsAsync(ct));

    [HttpPost("governance/requests")]
    [RequirePermission(PermissionKeys.IamGovernanceManage, PermissionKeys.IamIdentitiesView)]
    public async Task<ActionResult<AccessRequest>> CreateRequest([FromBody] CreateAccessRequestDto req, CancellationToken ct)
        => Ok(await _service.CreateAccessRequestAsync(req, ct));

    [HttpPost("governance/requests/{id}/decide")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<AccessRequest>> DecideRequest(string id, [FromBody] DecideAccessRequestDto req, CancellationToken ct)
        => Ok(await _service.DecideAccessRequestAsync(id, req, ct));

    [HttpPost("governance/requests/{id}/cancel")]
    [RequirePermission(PermissionKeys.IamGovernanceManage, PermissionKeys.IamIdentitiesView)]
    public async Task<ActionResult<AccessRequest>> CancelRequest(string id, CancellationToken ct)
        => Ok(await _service.CancelAccessRequestAsync(id, ct));

    [HttpGet("governance/delegations")]
    [RequirePermission(PermissionKeys.IamGovernanceView, PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<IReadOnlyList<ApprovalDelegation>>> ListDelegations(CancellationToken ct)
        => Ok(await _service.ListDelegationsAsync(ct));

    [HttpPost("governance/delegations")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<ApprovalDelegation>> CreateDelegation([FromBody] CreateApprovalDelegationDto req, CancellationToken ct)
        => Ok(await _service.CreateDelegationAsync(req, ct));

    [HttpPost("governance/delegations/{id}/revoke")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<IActionResult> RevokeDelegation(string id, CancellationToken ct)
    {
        await _service.RevokeDelegationAsync(id, ct);
        return NoContent();
    }

    [HttpGet("governance/campaigns")]
    [RequirePermission(PermissionKeys.IamGovernanceView, PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<IReadOnlyList<CertificationCampaign>>> ListCampaigns(CancellationToken ct)
        => Ok(await _service.ListCampaignsAsync(ct));

    [HttpPost("governance/campaigns")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<CertificationCampaign>> CreateCampaign([FromBody] CreateCertificationCampaignDto req, CancellationToken ct)
        => Ok(await _service.CreateCampaignAsync(req, ct));

    [HttpPost("governance/review-items/{itemId}/decide")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<AccessReviewItem>> DecideReviewItem(string itemId, [FromBody] DecideReviewItemDto req, CancellationToken ct)
        => Ok(await _service.DecideReviewItemAsync(itemId, req, ct));

    [HttpPost("governance/campaigns/{id}/escalate")]
    [RequirePermission(PermissionKeys.IamGovernanceManage)]
    public async Task<ActionResult<CertificationCampaign>> EscalateCampaign(string id, CancellationToken ct)
        => Ok(await _service.EscalateCampaignAsync(id, ct));
}
