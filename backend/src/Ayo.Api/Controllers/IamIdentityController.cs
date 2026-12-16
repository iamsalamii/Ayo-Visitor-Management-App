using Ayo.Api.Security;
using Ayo.Application.Iam;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/iam")]
public sealed class IamIdentityController : ControllerBase
{
    private readonly IamIdentityService _service;

    public IamIdentityController(IamIdentityService service) => _service = service;

    // --- PERSONS ---
    [HttpGet("persons")]
    [RequirePermission(PermissionKeys.IamIdentitiesView, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<Person>>> ListPersons([FromQuery] string? search, CancellationToken ct)
        => Ok(await _service.ListPersonsAsync(search, ct));

    [HttpPost("persons")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Person>> CreatePerson([FromBody] CreatePersonRequest req, CancellationToken ct)
        => Ok(await _service.CreatePersonAsync(req, ct));

    [HttpPut("persons/{id}")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Person>> UpdatePerson(string id, [FromBody] UpdatePersonRequest req, CancellationToken ct)
        => Ok(await _service.UpdatePersonAsync(id, req, ct));

    // --- IDENTITIES ---
    [HttpGet("identities")]
    [RequirePermission(PermissionKeys.IamIdentitiesView, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<Identity>>> ListIdentities([FromQuery] string? type, [FromQuery] string? status, CancellationToken ct)
        => Ok(await _service.ListIdentitiesAsync(type, status, ct));

    [HttpGet("identities/{id}")]
    [RequirePermission(PermissionKeys.IamIdentitiesView, PermissionKeys.UsersManage)]
    public async Task<ActionResult<object>> GetIdentityDetail(string id, CancellationToken ct)
        => Ok(await _service.GetIdentityDetailAsync(id, ct));

    [HttpPost("identities")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Identity>> CreateIdentity([FromBody] CreateIdentityRequest req, CancellationToken ct)
        => Ok(await _service.CreateIdentityAsync(req, ct));

    [HttpPost("identities/{id}/status")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Identity>> TransitionIdentityStatus(string id, [FromBody] TransitionIdentityStatusRequest req, CancellationToken ct)
        => Ok(await _service.TransitionIdentityStatusAsync(id, req, ct));

    [HttpPut("identities/{id}/attributes")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IdentityAttribute>> SetIdentityAttribute(string id, [FromBody] SetIdentityAttributeRequest req, CancellationToken ct)
        => Ok(await _service.SetIdentityAttributeAsync(id, req, ct));

    [HttpPost("identities/merge")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage)]
    public async Task<ActionResult<Identity>> MergeIdentities([FromBody] MergeIdentitiesRequest req, CancellationToken ct)
        => Ok(await _service.MergeIdentitiesAsync(req, ct));

    [HttpPost("identities/{id}/move")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Identity>> MoveIdentity(string id, [FromBody] MoveIdentityRequest req, CancellationToken ct)
        => Ok(await _service.MoveIdentityAsync(id, req, ct));

    [HttpPost("identities/{id}/offboard")]
    [RequirePermission(PermissionKeys.IamIdentitiesManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Identity>> OffboardIdentity(string id, [FromBody] OffboardIdentityRequest req, CancellationToken ct)
        => Ok(await _service.OffboardIdentityAsync(id, req, ct));

    // --- DIRECTORY / ORGANIZATION UNITS ---
    [HttpGet("directory/units")]
    [RequirePermission(PermissionKeys.IamIdentitiesView, PermissionKeys.IamDirectoryManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<OrganizationUnit>>> ListUnits(CancellationToken ct)
        => Ok(await _service.ListOrganizationUnitsAsync(ct));

    [HttpPost("directory/units")]
    [RequirePermission(PermissionKeys.IamDirectoryManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<OrganizationUnit>> CreateUnit([FromBody] CreateOrganizationUnitRequest req, CancellationToken ct)
        => Ok(await _service.CreateOrganizationUnitAsync(req, ct));

    [HttpPut("directory/units/{id}")]
    [RequirePermission(PermissionKeys.IamDirectoryManage, PermissionKeys.SettingsManage)]
    public async Task<ActionResult<OrganizationUnit>> UpdateUnit(string id, [FromBody] UpdateOrganizationUnitRequest req, CancellationToken ct)
        => Ok(await _service.UpdateOrganizationUnitAsync(id, req, ct));

    // --- ACCOUNTS ---
    [HttpGet("accounts")]
    [RequirePermission(PermissionKeys.IamIdentitiesView, PermissionKeys.IamAccountsManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<IReadOnlyList<Account>>> ListAccounts([FromQuery] string? status, [FromQuery] bool? orphanedOnly, CancellationToken ct)
        => Ok(await _service.ListAccountsAsync(status, orphanedOnly, ct));

    [HttpPost("accounts")]
    [RequirePermission(PermissionKeys.IamAccountsManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Account>> CreateAccount([FromBody] CreateAccountRequest req, CancellationToken ct)
        => Ok(await _service.CreateAccountAsync(req, ct));

    [HttpPost("accounts/{id}/status")]
    [RequirePermission(PermissionKeys.IamAccountsManage, PermissionKeys.UsersManage)]
    public async Task<ActionResult<Account>> TransitionAccountStatus(string id, [FromBody] TransitionAccountStatusRequest req, CancellationToken ct)
        => Ok(await _service.TransitionAccountStatusAsync(id, req, ct));
}
