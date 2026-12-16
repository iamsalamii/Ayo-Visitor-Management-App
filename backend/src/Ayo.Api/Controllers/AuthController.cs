using Ayo.Api.Security;
using Ayo.Application.Auth;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace Ayo.Api.Controllers;

[ApiController]
[Route("api/v1/auth")]
public sealed class AuthController : ControllerBase
{
    private const string RefreshCookieName = "ayo_refresh_token";
    private readonly AuthService _auth;
    private readonly IHostEnvironment _env;

    public AuthController(AuthService auth, IHostEnvironment env)
    {
        _auth = auth;
        _env = env;
    }

    [HttpPost("login")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthSessionDto>> Login(
        [FromBody] LoginRequest request,
        [FromServices] IValidator<LoginRequest> validator,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var (session, refresh) = await _auth.LoginAsync(request, ip, ct);
        SetRefreshCookie(refresh);
        return Ok(session);
    }

    [HttpPost("refresh")]
    [AllowAnonymous]
    [EnableRateLimiting("auth")]
    public async Task<ActionResult<AuthSessionDto>> Refresh(CancellationToken ct)
    {
        Request.Cookies.TryGetValue(RefreshCookieName, out var refreshToken);
        var ip = HttpContext.Connection.RemoteIpAddress?.ToString();
        var (session, newRefresh) = await _auth.RefreshAsync(refreshToken ?? string.Empty, ip, ct);
        SetRefreshCookie(newRefresh);
        return Ok(session);
    }

    [HttpPost("logout")]
    [AllowAnonymous]
    public async Task<IActionResult> Logout(CancellationToken ct)
    {
        Request.Cookies.TryGetValue(RefreshCookieName, out var refreshToken);
        await _auth.LogoutAsync(refreshToken, ct);
        Response.Cookies.Delete(RefreshCookieName, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = Request.IsHttps || _env.IsProduction(),
            Path = "/api/v1/auth"
        });
        return NoContent();
    }

    [HttpGet("me")]
    [RequirePermission()]
    public async Task<ActionResult<AuthSessionDto>> Me(CancellationToken ct)
        => Ok(await _auth.GetCurrentSessionAsync(ct));

    [HttpPost("change-password")]
    [RequirePermission()]
    public async Task<IActionResult> ChangePassword(
        [FromBody] ChangePasswordRequest request,
        [FromServices] IValidator<ChangePasswordRequest> validator,
        CancellationToken ct)
    {
        await validator.ValidateAndThrowAsync(request, ct);
        await _auth.ChangePasswordAsync(request, ct);
        return NoContent();
    }

    private void SetRefreshCookie(string refreshToken)
    {
        Response.Cookies.Append(RefreshCookieName, refreshToken, new CookieOptions
        {
            HttpOnly = true,
            SameSite = SameSiteMode.Strict,
            Secure = Request.IsHttps || _env.IsProduction(),
            Expires = DateTimeOffset.UtcNow.AddDays(7),
            Path = "/api/v1/auth"
        });
    }
}
