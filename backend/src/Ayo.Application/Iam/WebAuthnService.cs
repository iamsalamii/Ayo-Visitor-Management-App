using System.Security.Cryptography;
using Ayo.Application.Abstractions;
using Ayo.Application.Auth;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Fido2NetLib;
using Fido2NetLib.Objects;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;

namespace Ayo.Application.Iam;

public sealed record WebAuthnRegisterCompleteRequest(string ChallengeId, string? Label, AuthenticatorAttestationRawResponse AttestationResponse);
public sealed record WebAuthnLoginOptionsRequest(string Email);
public sealed record WebAuthnLoginCompleteRequest(string ChallengeId, AuthenticatorAssertionRawResponse AssertionResponse);

public sealed class WebAuthnService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IFido2 _fido2;
    private readonly IMemoryCache _cache;
    private readonly ITokenService _tokenService;
    private readonly IAuditService _audit;
    private readonly IClock _clock;

    public WebAuthnService(
        IAppDbContext db,
        ITenantContext tenant,
        IFido2 fido2,
        IMemoryCache cache,
        ITokenService tokenService,
        IAuditService audit,
        IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _fido2 = fido2;
        _cache = cache;
        _tokenService = tokenService;
        _audit = audit;
        _clock = clock;
    }

    public async Task<(string ChallengeId, CredentialCreateOptions Options)> BeginRegisterAsync(CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");
        var userId = _tenant.UserId ?? throw new UnauthorizedDomainException("Utilisateur authentifié requis.");

        var user = await _db.Users.AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId && u.Active, ct)
            ?? throw new NotFoundException("Utilisateur introuvable ou désactivé.");

        var existingCreds = await _db.MfaEnrollments.AsNoTracking()
            .Where(m => m.OrganizationId == orgId && m.UserId == userId && m.FactorType == "WebAuthn" && m.Enabled && m.CredentialId != null)
            .Select(m => m.CredentialId!)
            .ToListAsync(ct);

        var excludeDescriptors = existingCreds
            .Select(cid => new PublicKeyCredentialDescriptor(Convert.FromBase64String(cid)))
            .ToList();

        var fidoUser = new Fido2User
        {
            Id = System.Text.Encoding.UTF8.GetBytes(user.Id),
            Name = user.Email,
            DisplayName = $"{user.FirstName} {user.LastName}".Trim()
        };

        var options = _fido2.RequestNewCredential(new RequestNewCredentialParams
        {
            User = fidoUser,
            ExcludeCredentials = excludeDescriptors,
            AuthenticatorSelection = new AuthenticatorSelection
            {
                ResidentKey = ResidentKeyRequirement.Preferred,
                UserVerification = UserVerificationRequirement.Preferred
            },
            AttestationPreference = AttestationConveyancePreference.None
        });

        var challengeId = $"wreg-{Guid.NewGuid():N}";
        _cache.Set($"webauthn:reg:{orgId}:{userId}:{challengeId}", options, TimeSpan.FromMinutes(5));
        return (challengeId, options);
    }

    public async Task<object> CompleteRegisterAsync(WebAuthnRegisterCompleteRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");
        var userId = _tenant.UserId ?? throw new UnauthorizedDomainException("Utilisateur authentifié requis.");

        var cacheKey = $"webauthn:reg:{orgId}:{userId}:{req.ChallengeId}";
        if (!_cache.TryGetValue<CredentialCreateOptions>(cacheKey, out var options) || options is null)
            throw new BusinessRuleException("Challenge WebAuthn expiré ou introuvable.");

        _cache.Remove(cacheKey);

        IsCredentialIdUniqueToUserAsyncDelegate isUnique = async (args, token) =>
        {
            var cidBase64 = Convert.ToBase64String(args.CredentialId);
            return !await _db.MfaEnrollments.IgnoreQueryFilters()
                .AnyAsync(m => m.FactorType == "WebAuthn" && m.CredentialId == cidBase64, token);
        };

        var success = await _fido2.MakeNewCredentialAsync(new MakeNewCredentialParams
        {
            AttestationResponse = req.AttestationResponse,
            OriginalOptions = options,
            IsCredentialIdUniqueToUserCallback = isUnique
        }, ct);

        var credentialIdBase64 = Convert.ToBase64String(success.Id);
        var publicKeyBase64 = Convert.ToBase64String(success.PublicKey);

        var enrollment = new MfaEnrollment
        {
            Id = $"mfa-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            UserId = userId,
            FactorType = "WebAuthn",
            Label = string.IsNullOrWhiteSpace(req.Label) ? "Passkey FIDO2" : req.Label.Trim(),
            CredentialId = credentialIdBase64,
            PublicKey = publicKeyBase64,
            SignCount = success.SignCount,
            AaGuid = success.AaGuid.ToString(),
            AttestationFormat = success.AttestationFormat,
            Verified = true,
            Enabled = true,
            CreatedAt = _clock.UtcNow
        };
        _db.MfaEnrollments.Add(enrollment);
        _audit.Record(orgId, "PASSKEY_REGISTERED", "User", userId, $"Passkey FIDO2 '{enrollment.Label}' enregistrée.");
        await _db.SaveChangesAsync(ct);

        return new
        {
            enrollment.Id,
            enrollment.FactorType,
            enrollment.Label,
            enrollment.SignCount,
            enrollment.AaGuid,
            enrollment.Verified,
            enrollment.Enabled
        };
    }

    public async Task<(string ChallengeId, AssertionOptions Options)> BeginLoginAsync(string email, CancellationToken ct)
    {
        var normalized = email.Trim().ToLowerInvariant();
        var user = await _db.Users.IgnoreQueryFilters().AsNoTracking()
            .FirstOrDefaultAsync(u => u.Email.ToLower() == normalized && u.Active, ct)
            ?? throw new UnauthorizedDomainException("Compte introuvable ou désactivé.");

        var creds = await _db.MfaEnrollments.IgnoreQueryFilters().AsNoTracking()
            .Where(m => m.OrganizationId == user.OrganizationId && m.UserId == user.Id && m.FactorType == "WebAuthn" && m.Enabled && m.Verified && m.CredentialId != null)
            .ToListAsync(ct);

        if (creds.Count == 0)
            throw new BusinessRuleException("Aucune Passkey FIDO2 enregistrée pour ce compte.");

        var allowed = creds.Select(c => new PublicKeyCredentialDescriptor(Convert.FromBase64String(c.CredentialId!))).ToList();
        var options = _fido2.GetAssertionOptions(new GetAssertionOptionsParams
        {
            AllowedCredentials = allowed,
            UserVerification = UserVerificationRequirement.Preferred
        });

        var challengeId = $"wlog-{Guid.NewGuid():N}";
        _cache.Set($"webauthn:login:{challengeId}", (user.Id, user.OrganizationId, options), TimeSpan.FromMinutes(5));
        return (challengeId, options);
    }

    public async Task<(AuthSessionDto Session, string RefreshToken)> CompleteLoginAsync(
        WebAuthnLoginCompleteRequest req, string? ipAddress, CancellationToken ct)
    {
        var cacheKey = $"webauthn:login:{req.ChallengeId}";
        if (!_cache.TryGetValue<(string UserId, string OrgId, AssertionOptions Options)>(cacheKey, out var cached))
            throw new UnauthorizedDomainException("Challenge Passkey expiré ou introuvable.");

        _cache.Remove(cacheKey);

        var user = await _db.Users.IgnoreQueryFilters()
            .Include(u => u.AllowedSites)
            .FirstOrDefaultAsync(u => u.Id == cached.UserId && u.OrganizationId == cached.OrgId, ct)
            ?? throw new UnauthorizedDomainException("Compte indisponible.");

        if (!user.Active)
            throw new ForbiddenException("Ce compte utilisateur est désactivé.");

        if (!string.IsNullOrWhiteSpace(user.IdentityId))
        {
            var identityActive = await _db.Identities.IgnoreQueryFilters().AsNoTracking()
                .AnyAsync(i => i.Id == user.IdentityId && i.OrganizationId == user.OrganizationId && i.Status == "Active", ct);
            if (!identityActive)
                throw new ForbiddenException("L'identité associée est suspendue ou inactive.");
        }

        var rawCredId = Convert.ToBase64String(req.AssertionResponse.RawId);
        var enrollment = await _db.MfaEnrollments.IgnoreQueryFilters()
            .FirstOrDefaultAsync(m => m.OrganizationId == user.OrganizationId && m.UserId == user.Id
                && m.FactorType == "WebAuthn" && m.Enabled && m.CredentialId == rawCredId, ct)
            ?? throw new UnauthorizedDomainException("Passkey non reconnue.");

        IsUserHandleOwnerOfCredentialIdAsync isOwner = (args, token) => Task.FromResult(true);

        var result = await _fido2.MakeAssertionAsync(new MakeAssertionParams
        {
            AssertionResponse = req.AssertionResponse,
            OriginalOptions = cached.Options,
            StoredPublicKey = Convert.FromBase64String(enrollment.PublicKey!),
            StoredSignatureCounter = (uint)enrollment.SignCount,
            IsUserHandleOwnerOfCredentialIdCallback = isOwner
        }, ct);

        var now = _clock.UtcNow;
        if (result.SignCount > 0 && result.SignCount <= enrollment.SignCount)
            throw new UnauthorizedDomainException("Compteur WebAuthn invalide (rejeu détecté).");

        enrollment.SignCount = result.SignCount;
        enrollment.LastUsedAt = now;

        var authSession = new AuthSession
        {
            Id = $"ses-{Guid.NewGuid():N}"[..16],
            OrganizationId = user.OrganizationId,
            UserId = user.Id,
            DeviceLabel = $"Passkey ({enrollment.Label})",
            IpAddress = ipAddress,
            CreatedAt = now,
            LastActivityAt = now,
            ExpiresAt = now.AddDays(7)
        };
        _db.AuthSessions.Add(authSession);

        var (rawRefresh, refreshHash) = _tokenService.GenerateRefreshToken();
        _db.RefreshTokens.Add(new RefreshToken
        {
            Id = $"rt-{Guid.NewGuid():N}",
            UserId = user.Id,
            SessionId = authSession.Id,
            OrganizationId = user.OrganizationId,
            TokenHash = refreshHash,
            ExpiresAt = now.AddDays(7),
            CreatedAt = now,
            CreatedByIp = ipAddress
        });

        var role = await _db.Roles.IgnoreQueryFilters()
            .Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == user.RoleId && r.OrganizationId == user.OrganizationId, ct);
        var org = await _db.Organizations.FirstAsync(o => o.Id == user.OrganizationId, ct);
        var permissions = role?.RolePermissions.Select(rp => rp.PermissionKey).ToArray() ?? Array.Empty<string>();
        var allowedSites = user.AllowedSites.Select(s => s.SiteId).ToArray();
        var accessToken = _tokenService.GenerateAccessToken(user, permissions, allowedSites, authSession.Id);

        _audit.Record(user.OrganizationId, "AUTH_PASSKEY_LOGIN", "User", user.Id, $"Connexion via Passkey '{enrollment.Label}'.",
            actorNameOverride: $"{user.FirstName} {user.LastName}", actorRoleOverride: user.RoleId);
        await _db.SaveChangesAsync(ct);

        var dto = new AuthUserDto(
            user.Id, user.OrganizationId, user.FirstName, user.LastName, user.Email,
            user.RoleId, role?.Name ?? user.RoleId, user.AllSitesAccess, allowedSites,
            user.DepartmentId, user.AvatarInitials, user.Title, permissions);

        return (new AuthSessionDto(accessToken, dto, org), rawRefresh);
    }
}
