using Ayo.Domain.Entities;

namespace Ayo.Application.Abstractions;

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string passwordHash);
}

public interface ITokenService
{
    string GenerateAccessToken(User user, IReadOnlyCollection<string> permissions, IReadOnlyCollection<string> allowedSiteIds, string? sessionId = null);
    (string RawToken, string TokenHash) GenerateRefreshToken();
    string HashToken(string rawToken);
}

public interface IQrTokenService
{
    (string RawToken, string TokenHash, string Preview) GenerateQrToken(string invitationId, string organizationId);
    string HashQrToken(string rawToken);
}

public interface ISecretProtector
{
    string Protect(string plaintext);
    string Unprotect(string protectedValue);
    bool IsProtected(string? storedValue);
    string MigrateToProtected(string storedValue);
}

public interface IAuditService
{
    void Record(
        string organizationId,
        string action,
        string entityType,
        string entityId,
        string details,
        string? siteId = null,
        string outcome = "Success",
        string? actorNameOverride = null,
        string? actorRoleOverride = null);
}

public interface INotificationService
{
    void Enqueue(
        string organizationId,
        string category,
        string title,
        string message,
        string? siteId = null,
        string? entityType = null,
        string? entityId = null,
        string? targetRoute = null,
        string? recipientUserId = null);
}
