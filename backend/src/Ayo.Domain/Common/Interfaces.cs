namespace Ayo.Domain.Common;

public interface ITenantScoped
{
    string OrganizationId { get; set; }
}

public interface IClock
{
    DateTimeOffset UtcNow { get; }
}

public interface ITenantContext
{
    string? OrganizationId { get; }
    string? UserId { get; }
    string? SessionId { get; }
    string? ActorName { get; }
    string? ActorRole { get; }
    bool IsAuthenticated { get; }
    bool AllSitesAccess { get; }
    IReadOnlyCollection<string> AllowedSiteIds { get; }
    IReadOnlyCollection<string> Permissions { get; }
    bool HasSiteAccess(string siteId);
    bool HasPermission(string permission);
}

public abstract class DomainException : Exception
{
    public int StatusCode { get; }
    public string ErrorCode { get; }

    protected DomainException(string message, int statusCode, string errorCode)
        : base(message)
    {
        StatusCode = statusCode;
        ErrorCode = errorCode;
    }
}

public sealed class NotFoundException : DomainException
{
    public NotFoundException(string message) : base(message, 404, "not_found") { }
}

public sealed class ConflictException : DomainException
{
    public ConflictException(string message) : base(message, 409, "conflict") { }
}

public sealed class ForbiddenException : DomainException
{
    public ForbiddenException(string message) : base(message, 403, "forbidden") { }
}

public sealed class BusinessRuleException : DomainException
{
    public BusinessRuleException(string message) : base(message, 422, "business_rule_violation") { }
}

public sealed class UnauthorizedDomainException : DomainException
{
    public UnauthorizedDomainException(string message) : base(message, 401, "unauthorized") { }
}
