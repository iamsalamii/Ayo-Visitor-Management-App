using Ayo.Domain.Common;

namespace Ayo.Domain.Entities;

public class AuthSession : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string DeviceLabel { get; set; } = "Web Browser";
    public string? IpAddress { get; set; }
    public string? UserAgent { get; set; }
    public bool IsTrustedDevice { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset LastActivityAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset ExpiresAt { get; set; }
    public DateTimeOffset? RevokedAt { get; set; }
}

public class MfaEnrollment : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string FactorType { get; set; } = "TOTP"; // TOTP | WebAuthn
    public string Label { get; set; } = "Authenticator App";
    public string? SecretBase32 { get; set; }
    public string? CredentialId { get; set; }
    public string? PublicKey { get; set; }
    public long SignCount { get; set; }
    public string? AaGuid { get; set; }
    public string? AttestationFormat { get; set; }
    public bool Verified { get; set; }
    public bool Enabled { get; set; }
    public long? LastUsedTimeStep { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? LastUsedAt { get; set; }
}

public class OrgSecurityPolicy : ITenantScoped
{
    public string OrganizationId { get; set; } = string.Empty;
    public bool RequireMfaForAdmins { get; set; }
    public bool RequireMfaForAllUsers { get; set; }
    public bool AllowTotp { get; set; } = true;
    public bool AllowPasskeys { get; set; } = true;
    public int SessionTimeoutMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 7;
    public string AllowedDomainsCsv { get; set; } = string.Empty;
    public int AuditRetentionDays { get; set; } = 365;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public class MfaRecoveryCode : ITenantScoped
{
    public string Id { get; set; } = string.Empty;
    public string OrganizationId { get; set; } = string.Empty;
    public string UserId { get; set; } = string.Empty;
    public string CodeHash { get; set; } = string.Empty;
    public DateTimeOffset? UsedAt { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}
