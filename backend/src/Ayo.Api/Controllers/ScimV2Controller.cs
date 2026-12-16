using System.Text.Json;
using Ayo.Application.Iam;
using Ayo.Domain.Common;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace Ayo.Api.Controllers;

[ApiController]
[AllowAnonymous]
[Route("scim/v2")]
[Produces("application/scim+json", "application/json")]
public sealed class ScimV2Controller : ControllerBase
{
    private readonly IamProvisioningAndPhysicalService _service;

    public ScimV2Controller(IamProvisioningAndPhysicalService service) => _service = service;

    private IActionResult ScimError(int status, string detail, string? scimType = null)
        => StatusCode(status, new
        {
            schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:Error" },
            status = status.ToString(),
            scimType,
            detail
        });

    [HttpGet("ServiceProviderConfig")]
    public IActionResult ServiceProviderConfig() => Ok(new
    {
        schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig" },
        patch = new { supported = true },
        bulk = new { supported = false, maxOperations = 0, maxPayloadSize = 0 },
        filter = new { supported = true, maxResults = 200 },
        changePassword = new { supported = false },
        sort = new { supported = true },
        etag = new { supported = true },
        authenticationSchemes = new[]
        {
            new { type = "oauthbearertoken", name = "OAuth Bearer Token", description = "SCIM 2.0 Bearer Token per tenant" }
        }
    });

    [HttpGet("Schemas")]
    public IActionResult Schemas() => Ok(new
    {
        schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:ListResponse" },
        totalResults = 2,
        startIndex = 1,
        itemsPerPage = 2,
        Resources = new object[]
        {
            new
            {
                id = "urn:ietf:params:scim:schemas:core:2.0:User",
                name = "User",
                description = "User Account (AYO Unified IAM)",
                attributes = new object[]
                {
                    new { name = "userName", type = "string", multiValued = false, required = true, uniqueness = "server" },
                    new { name = "externalId", type = "string", multiValued = false, required = false },
                    new { name = "displayName", type = "string", multiValued = false, required = false },
                    new { name = "active", type = "boolean", multiValued = false, required = false },
                    new { name = "emails", type = "complex", multiValued = true, required = false }
                }
            },
            new
            {
                id = "urn:ietf:params:scim:schemas:core:2.0:Group",
                name = "Group",
                description = "Group (AYO Unified IAM)",
                attributes = new object[]
                {
                    new { name = "displayName", type = "string", multiValued = false, required = true },
                    new { name = "externalId", type = "string", multiValued = false, required = false },
                    new { name = "members", type = "complex", multiValued = true, required = false }
                }
            }
        }
    });

    [HttpGet("ResourceTypes")]
    public IActionResult ResourceTypes() => Ok(new
    {
        schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:ListResponse" },
        totalResults = 2,
        startIndex = 1,
        itemsPerPage = 2,
        Resources = new object[]
        {
            new { schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:ResourceType" }, id = "User", name = "User", endpoint = "/scim/v2/Users", schema = "urn:ietf:params:scim:schemas:core:2.0:User" },
            new { schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:ResourceType" }, id = "Group", name = "Group", endpoint = "/scim/v2/Groups", schema = "urn:ietf:params:scim:schemas:core:2.0:Group" }
        }
    });

    private async Task<string?> AuthenticateScimAsync(CancellationToken ct)
        => await _service.ResolveOrgFromScimBearerAsync(Request.Headers.Authorization.FirstOrDefault(), ct);

    [HttpGet("Users")]
    public async Task<IActionResult> ListUsers(
        [FromQuery] string? filter,
        [FromQuery] int startIndex = 1,
        [FromQuery] int count = 50,
        [FromQuery] string? sortBy = null,
        [FromQuery] string? sortOrder = null,
        CancellationToken ct = default)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        return Ok(await _service.ScimListUsersAsync(orgId, filter, startIndex, count, sortBy, sortOrder, ct));
    }

    [HttpGet("Users/{id}")]
    public async Task<IActionResult> GetUser(string id, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimGetUserAsync(orgId, id, ct);
        Response.Headers.ETag = etag;
        return Ok(res);
    }

    [HttpPost("Users")]
    public async Task<IActionResult> CreateUser([FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (created, res, etag) = await _service.ScimCreateUserAsync(orgId, body, ct);
        Response.Headers.ETag = etag;
        return created ? StatusCode(StatusCodes.Status201Created, res) : Ok(res);
    }

    [HttpPut("Users/{id}")]
    public async Task<IActionResult> ReplaceUser(string id, [FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        try
        {
            var ifMatch = Request.Headers.IfMatch.FirstOrDefault();
            var (res, etag) = await _service.ScimPutUserAsync(orgId, id, body, ifMatch, ct);
            Response.Headers.ETag = etag;
            return Ok(res);
        }
        catch (ConflictException ex)
        {
            return ScimError(412, ex.Message, "preconditionFailed");
        }
    }

    [HttpPatch("Users/{id}")]
    public async Task<IActionResult> PatchUser(string id, [FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimPatchUserAsync(orgId, id, body, ct);
        Response.Headers.ETag = etag;
        return Ok(res);
    }

    [HttpDelete("Users/{id}")]
    public async Task<IActionResult> DeleteUser(string id, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        await _service.ScimDeleteUserAsync(orgId, id, ct);
        return NoContent();
    }

    // --- SCIM 2.0 GROUPS ---
    [HttpGet("Groups")]
    public async Task<IActionResult> ListGroups(
        [FromQuery] string? filter,
        [FromQuery] int startIndex = 1,
        [FromQuery] int count = 50,
        CancellationToken ct = default)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        return Ok(await _service.ScimListGroupsAsync(orgId, filter, startIndex, count, ct));
    }

    [HttpGet("Groups/{id}")]
    public async Task<IActionResult> GetGroup(string id, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimGetGroupAsync(orgId, id, ct);
        Response.Headers.ETag = etag;
        return Ok(res);
    }

    [HttpPost("Groups")]
    public async Task<IActionResult> CreateGroup([FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimCreateGroupAsync(orgId, body, ct);
        Response.Headers.ETag = etag;
        return StatusCode(StatusCodes.Status201Created, res);
    }

    [HttpPut("Groups/{id}")]
    public async Task<IActionResult> ReplaceGroup(string id, [FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimPutGroupAsync(orgId, id, body, ct);
        Response.Headers.ETag = etag;
        return Ok(res);
    }

    [HttpPatch("Groups/{id}")]
    public async Task<IActionResult> PatchGroup(string id, [FromBody] JsonElement body, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        var (res, etag) = await _service.ScimPatchGroupAsync(orgId, id, body, ct);
        Response.Headers.ETag = etag;
        return Ok(res);
    }

    [HttpDelete("Groups/{id}")]
    public async Task<IActionResult> DeleteGroup(string id, CancellationToken ct)
    {
        var orgId = await AuthenticateScimAsync(ct);
        if (orgId is null) return ScimError(401, "Invalid SCIM token.");
        await _service.ScimDeleteGroupAsync(orgId, id, ct);
        return NoContent();
    }
}
