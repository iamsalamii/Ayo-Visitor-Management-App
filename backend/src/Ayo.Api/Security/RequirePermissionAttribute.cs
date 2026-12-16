using Ayo.Application.Iam;
using Ayo.Domain.Common;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;

namespace Ayo.Api.Security;

[AttributeUsage(AttributeTargets.Class | AttributeTargets.Method, AllowMultiple = true)]
public sealed class RequirePermissionAttribute : Attribute, IAsyncAuthorizationFilter
{
    private readonly string[] _anyOfPermissions;

    public RequirePermissionAttribute(params string[] anyOfPermissions)
    {
        _anyOfPermissions = anyOfPermissions;
    }

    public async Task OnAuthorizationAsync(AuthorizationFilterContext context)
    {
        var tenant = context.HttpContext.RequestServices.GetRequiredService<ITenantContext>();
        if (!tenant.IsAuthenticated)
        {
            context.Result = new UnauthorizedObjectResult(new ProblemDetails
            {
                Status = 401,
                Title = "unauthorized",
                Detail = "Authentification requise."
            });
            return;
        }

        // SEC-11: Reject user JWTs missing a session identifier (sid)
        if (string.IsNullOrWhiteSpace(tenant.SessionId))
        {
            context.Result = new UnauthorizedObjectResult(new ProblemDetails
            {
                Status = 401,
                Title = "unauthorized",
                Detail = "Jeton de session invalide ou obsolète (sid manquant)."
            });
            return;
        }

        // Server-side live re-evaluation against DB so revocations take effect immediately (never trust stale JWT perm claims)
        bool allowed;
        if (!string.IsNullOrWhiteSpace(tenant.OrganizationId) && !string.IsNullOrWhiteSpace(tenant.UserId))
        {
            var engine = context.HttpContext.RequestServices.GetRequiredService<IAuthorizationEngine>();
            allowed = await engine.EvaluatePermissionAsync(
                tenant.OrganizationId,
                tenant.UserId,
                _anyOfPermissions,
                tenant.SessionId,
                context.HttpContext.RequestAborted);
        }
        else
        {
            allowed = _anyOfPermissions.Length == 0 || _anyOfPermissions.Any(tenant.HasPermission);
        }

        if (!allowed)
        {
            context.Result = new ObjectResult(new ProblemDetails
            {
                Status = 403,
                Title = "forbidden",
                Detail = "Permission insuffisante ou accès révoqué pour cette opération."
            })
            {
                StatusCode = StatusCodes.Status403Forbidden
            };
        }
    }
}
