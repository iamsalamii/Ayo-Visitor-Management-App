using Ayo.Application.Public;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/public")]
[AllowAnonymous]
[EnableRateLimiting("public")]
public sealed class PublicController : ControllerBase
{
    private readonly PublicKioskService _service;
    public PublicController(PublicKioskService service) => _service = service;

    [HttpGet("invitations/{code}")]
    public async Task<ActionResult<PublicInvitationDto>> GetInvitation(string code, CancellationToken ct)
        => Ok(await _service.GetPublicInvitationAsync(code, ct));

    [HttpPost("invitations/{code}/confirm")]
    public async Task<ActionResult<PublicInvitationDto>> ConfirmInvitation(string code, CancellationToken ct)
        => Ok(await _service.ConfirmInvitationAsync(code, ct));

    [HttpGet("kiosk/bootstrap")]
    public async Task<ActionResult<object>> KioskBootstrap([FromQuery] string? siteId, CancellationToken ct)
        => Ok(await _service.GetKioskBootstrapAsync(siteId, ct));

    [HttpPost("kiosk/verify-code")]
    public async Task<ActionResult<KioskVerifyResultDto>> VerifyCode([FromBody] KioskVerifyCodeRequest request, CancellationToken ct)
        => Ok(await _service.VerifyKioskCodeAsync(request, ct));

    [HttpPost("kiosk/check-in")]
    public async Task<ActionResult<KioskRegisterResultDto>> CheckIn([FromBody] KioskCheckInRequest request, CancellationToken ct)
        => Ok(await _service.CheckInFromKioskAsync(request, ct));

    [HttpPost("kiosk/register")]
    public async Task<ActionResult<KioskRegisterResultDto>> Register([FromBody] KioskRegisterRequest request, CancellationToken ct)
        => Ok(await _service.RegisterWalkInFromKioskAsync(request, ct));

    [HttpPost("kiosk/assistance")]
    public async Task<IActionResult> Assistance([FromBody] KioskAssistanceRequest request, CancellationToken ct)
    {
        await _service.RequestAssistanceAsync(request, ct);
        return NoContent();
    }
}
