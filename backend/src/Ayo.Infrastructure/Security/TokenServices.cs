using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Ayo.Application.Abstractions;
using Ayo.Domain.Entities;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace Ayo.Infrastructure.Security;

public sealed class JwtTokenService : ITokenService
{
    private readonly string _issuer;
    private readonly string _audience;
    private readonly byte[] _signingKey;
    private readonly int _accessTokenMinutes;

    public JwtTokenService(IConfiguration configuration)
    {
        _issuer = configuration["Jwt:Issuer"] ?? "Ayo.Api";
        _audience = configuration["Jwt:Audience"] ?? "Ayo.Frontend";
        var key = configuration["Jwt:SigningKey"] ?? throw new InvalidOperationException("Jwt:SigningKey is not configured.");
        if (key.Length < 32) throw new InvalidOperationException("Jwt:SigningKey must be at least 32 characters.");
        _signingKey = Encoding.UTF8.GetBytes(key);
        _accessTokenMinutes = int.TryParse(configuration["Jwt:AccessTokenMinutes"], out var m) ? m : 15;
    }

    public string GenerateAccessToken(User user, IReadOnlyCollection<string> permissions, IReadOnlyCollection<string> allowedSiteIds, string? sessionId = null)
    {
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new("org_id", user.OrganizationId),
            new("role_id", user.RoleId),
            new("actor_name", $"{user.FirstName} {user.LastName}"),
            new("all_sites", user.AllSitesAccess ? "true" : "false"),
        };

        if (!string.IsNullOrWhiteSpace(sessionId))
            claims.Add(new Claim("sid", sessionId));

        foreach (var p in permissions)
            claims.Add(new Claim("perm", p));

        foreach (var s in allowedSiteIds)
            claims.Add(new Claim("site", s));

        var creds = new SigningCredentials(new SymmetricSecurityKey(_signingKey), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(
            issuer: _issuer,
            audience: _audience,
            claims: claims,
            notBefore: DateTime.UtcNow,
            expires: DateTime.UtcNow.AddMinutes(_accessTokenMinutes),
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    public (string RawToken, string TokenHash) GenerateRefreshToken()
    {
        var bytes = RandomNumberGenerator.GetBytes(48);
        var raw = Convert.ToBase64String(bytes);
        return (raw, HashToken(raw));
    }

    public string HashToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken));
        return Convert.ToHexString(bytes);
    }
}

public sealed class HmacQrTokenService : IQrTokenService
{
    private readonly byte[] _hmacKey;

    public HmacQrTokenService(IConfiguration configuration)
    {
        var secret = configuration["Qr:HmacKey"] ?? configuration["Jwt:SigningKey"]
            ?? throw new InvalidOperationException("Qr:HmacKey is not configured.");
        _hmacKey = Encoding.UTF8.GetBytes(secret);
    }

    public (string RawToken, string TokenHash, string Preview) GenerateQrToken(string invitationId, string organizationId)
    {
        var nonce = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
        var payload = $"{organizationId}:{invitationId}:{nonce}";
        using var hmac = new HMACSHA256(_hmacKey);
        var sig = Convert.ToHexString(hmac.ComputeHash(Encoding.UTF8.GetBytes(payload)))[..24];
        var raw = $"AYO-{nonce[..12]}-{sig}";
        var preview = $"AYO-••••-{sig[^6..]}";
        return (raw, HashQrToken(raw), preview);
    }

    public string HashQrToken(string rawToken)
    {
        var bytes = SHA256.HashData(Encoding.UTF8.GetBytes(rawToken.Trim()));
        return Convert.ToHexString(bytes);
    }
}
