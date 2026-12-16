using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Auth;

public sealed record LoginRequest(string Email, string Password, string? TotpCode = null, string? RecoveryCode = null);
public sealed record ChangePasswordRequest(string CurrentPassword, string NewPassword);

public sealed record AuthUserDto(
    string Id,
    string OrganizationId,
    string FirstName,
    string LastName,
    string Email,
    string RoleId,
    string RoleName,
    bool AllSitesAccess,
    IReadOnlyList<string> AllowedSiteIds,
    string DepartmentId,
    string AvatarInitials,
    string Title,
    IReadOnlyList<string> Permissions);

public sealed record AuthSessionDto(string AccessToken, AuthUserDto User, Organization Organization);

public sealed class LoginRequestValidator : AbstractValidator<LoginRequest>
{
    public LoginRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty().EmailAddress().MaximumLength(256);
        RuleFor(x => x.Password).NotEmpty().MinimumLength(6).MaximumLength(128);
    }
}

public sealed class ChangePasswordRequestValidator : AbstractValidator<ChangePasswordRequest>
{
    public ChangePasswordRequestValidator()
    {
        RuleFor(x => x.CurrentPassword).NotEmpty();
        RuleFor(x => x.NewPassword).NotEmpty().MinimumLength(10).MaximumLength(128);
    }
}

public sealed class AuthService
{
    private readonly IAppDbContext _db;
    private readonly IPasswordHasher _passwordHasher;
    private readonly ITokenService _tokenService;
    private readonly IAuditService _audit;
    private readonly IClock _clock;
    private readonly ITenantContext _tenant;
    private readonly ISecretProtector _secretProtector;

    public AuthService(
        IAppDbContext db,
        IPasswordHasher passwordHasher,
        ITokenService tokenService,
        IAuditService audit,
        IClock clock,
        ITenantContext tenant,
        ISecretProtector secretProtector)
    {
        _db = db;
        _passwordHasher = passwordHasher;
        _tokenService = tokenService;
        _audit = audit;
        _clock = clock;
        _tenant = tenant;
        _secretProtector = secretProtector;
    }

    public async Task<(AuthSessionDto Session, string RefreshToken)> LoginAsync(
        LoginRequest request, string? ipAddress, CancellationToken ct)
    {
        var email = request.Email.Trim().ToLowerInvariant();
        var user = await _db.Users
            .Include(u => u.AllowedSites)
            .FirstOrDefaultAsync(u => u.Email.ToLower() == email, ct);

        if (user is null)
            throw new UnauthorizedDomainException("Identifiants invalides.");

        if (!user.Active)
            throw new ForbiddenException("Ce compte utilisateur est désactivé.");

        var now = _clock.UtcNow;
        if (user.LockoutUntil.HasValue && user.LockoutUntil.Value > now)
            throw new ForbiddenException("Compte temporairement verrouillé suite à plusieurs échecs. Réessayez plus tard.");

        if (!string.IsNullOrWhiteSpace(user.IdentityId))
        {
            var linkedIdentity = await _db.Identities.AsNoTracking()
                .FirstOrDefaultAsync(i => i.Id == user.IdentityId && i.OrganizationId == user.OrganizationId, ct);
            if (linkedIdentity is null || linkedIdentity.Status != "Active")
                throw new ForbiddenException("L'identité associée à ce compte est suspendue ou inactive.");
        }

        if (!_passwordHasher.Verify(request.Password, user.PasswordHash))
        {
            user.FailedLoginAttempts++;
            if (user.FailedLoginAttempts >= 5)
            {
                user.LockoutUntil = now.AddMinutes(15);
                _audit.Record(user.OrganizationId, "AUTH_LOCKOUT", "User", user.Id,
                    "Compte verrouillé 15 minutes après 5 tentatives échouées.", outcome: "Blocked",
                    actorNameOverride: $"{user.FirstName} {user.LastName}", actorRoleOverride: user.RoleId);
            }
            await _db.SaveChangesAsync(ct);
            throw new UnauthorizedDomainException("Identifiants invalides.");
        }

        // Check MFA TOTP if enrolled and enabled for this user, or required by OrgSecurityPolicy
        var totpEnrollment = await _db.MfaEnrollments
            .FirstOrDefaultAsync(m => m.OrganizationId == user.OrganizationId && m.UserId == user.Id && m.FactorType == "TOTP" && m.Enabled && m.Verified, ct);
        if (totpEnrollment is null)
        {
            var policy = await _db.OrgSecurityPolicies.AsNoTracking()
                .FirstOrDefaultAsync(p => p.OrganizationId == user.OrganizationId, ct);
            var isAdmin = user.RoleId is Ayo.Domain.Permissions.RoleIds.SuperAdmin or Ayo.Domain.Permissions.RoleIds.OrgAdmin or Ayo.Domain.Permissions.RoleIds.SecurityOfficer;
            if (policy is not null && (policy.RequireMfaForAllUsers || (policy.RequireMfaForAdmins && isAdmin)))
            {
                var hasPasskey = await _db.MfaEnrollments.AsNoTracking()
                    .AnyAsync(m => m.OrganizationId == user.OrganizationId && m.UserId == user.Id && m.FactorType == "WebAuthn" && m.Enabled && m.Verified, ct);
                if (!hasPasskey)
                    throw new ForbiddenException("MFA_ENROLLMENT_REQUIRED: La politique de sécurité de l'organisation exige le MFA pour votre compte.");
            }
        }
        if (totpEnrollment is not null)
        {
            if (!string.IsNullOrWhiteSpace(request.RecoveryCode))
            {
                var candidate = request.RecoveryCode.Trim().ToUpperInvariant();
                var unusedCodes = await _db.MfaRecoveryCodes
                    .Where(r => r.OrganizationId == user.OrganizationId && r.UserId == user.Id && r.UsedAt == null)
                    .ToListAsync(ct);

                var matched = unusedCodes.FirstOrDefault(r => _passwordHasher.Verify(candidate, r.CodeHash));
                if (matched is null)
                    throw new UnauthorizedDomainException("Code de récupération invalide ou déjà utilisé.");

                matched.UsedAt = now;
                totpEnrollment.LastUsedAt = now;
                _audit.Record(user.OrganizationId, "MFA_RECOVERY_CODE_USED", "User", user.Id, "Connexion via code de récupération à usage unique.",
                    actorNameOverride: $"{user.FirstName} {user.LastName}", actorRoleOverride: user.RoleId);
            }
            else if (!string.IsNullOrWhiteSpace(request.TotpCode))
            {
                var rawSecret = _secretProtector.Unprotect(totpEnrollment.SecretBase32 ?? string.Empty);
                var secretBytes = OtpNet.Base32Encoding.ToBytes(rawSecret);
                var totp = new OtpNet.Totp(secretBytes);
                if (!totp.VerifyTotp(request.TotpCode.Trim(), out var timeStepMatched, new OtpNet.VerificationWindow(1, 1)))
                    throw new UnauthorizedDomainException("Code MFA TOTP invalide.");

                if (totpEnrollment.LastUsedTimeStep.HasValue && timeStepMatched <= totpEnrollment.LastUsedTimeStep.Value)
                    throw new UnauthorizedDomainException("Code MFA TOTP déjà utilisé (rejeu bloqué).");

                totpEnrollment.LastUsedTimeStep = timeStepMatched;
                totpEnrollment.LastUsedAt = now;
            }
            else
            {
                throw new ForbiddenException("MFA_REQUIRED: Un code TOTP à 6 chiffres ou un code de récupération est requis.");
            }
        }

        user.FailedLoginAttempts = 0;
        user.LockoutUntil = null;

        var authSession = new AuthSession
        {
            Id = $"ses-{Guid.NewGuid():N}"[..16],
            OrganizationId = user.OrganizationId,
            UserId = user.Id,
            DeviceLabel = "Web / API Session",
            IpAddress = ipAddress,
            CreatedAt = now,
            LastActivityAt = now,
            ExpiresAt = now.AddDays(7)
        };
        _db.AuthSessions.Add(authSession);

        var linkedAcc = await _db.Accounts.FirstOrDefaultAsync(a => a.OrganizationId == user.OrganizationId && a.LegacyUserId == user.Id, ct);
        if (linkedAcc is not null) linkedAcc.LastLoginAt = now;

        var (session, rawRefresh) = await IssueSessionAsync(user, ipAddress, authSession.Id, ct);
        _audit.Record(user.OrganizationId, "AUTH_LOGIN", "User", user.Id, "Connexion réussie.",
            actorNameOverride: $"{user.FirstName} {user.LastName}", actorRoleOverride: user.RoleId);
        await _db.SaveChangesAsync(ct);

        return (session, rawRefresh);
    }

    public async Task<(AuthSessionDto Session, string NewRefreshToken)> RefreshAsync(
        string rawRefreshToken, string? ipAddress, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(rawRefreshToken))
            throw new UnauthorizedDomainException("Refresh token manquant.");

        var hash = _tokenService.HashToken(rawRefreshToken);
        var existing = await _db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (existing is null)
            throw new UnauthorizedDomainException("Session invalide.");

        var now = _clock.UtcNow;
        if (existing.RevokedAt is not null)
        {
            // Reuse detection: revoke all active refresh tokens for this user
            var activeTokens = await _db.RefreshTokens
                .Where(t => t.UserId == existing.UserId && t.RevokedAt == null)
                .ToListAsync(ct);
            foreach (var t in activeTokens)
                t.RevokedAt = now;
            await _db.SaveChangesAsync(ct);
            throw new UnauthorizedDomainException("Réutilisation de session détectée. Veuillez vous reconnecter.");
        }

        if (existing.ExpiresAt <= now)
            throw new UnauthorizedDomainException("Session expirée.");

        var user = await _db.Users
            .Include(u => u.AllowedSites)
            .FirstOrDefaultAsync(u => u.Id == existing.UserId, ct);

        if (user is null || !user.Active)
            throw new UnauthorizedDomainException("Compte indisponible.");

        if (user.LockoutUntil.HasValue && user.LockoutUntil.Value > now)
            throw new UnauthorizedDomainException("Compte temporairement verrouillé.");

        if (!string.IsNullOrWhiteSpace(user.IdentityId))
        {
            var identityActive = await _db.Identities.AsNoTracking()
                .AnyAsync(i => i.Id == user.IdentityId && i.OrganizationId == user.OrganizationId && i.Status == "Active", ct);
            if (!identityActive)
            {
                existing.RevokedAt = now;
                if (!string.IsNullOrWhiteSpace(existing.SessionId))
                {
                    var linkedSession = await _db.AuthSessions
                        .FirstOrDefaultAsync(s => s.Id == existing.SessionId && s.OrganizationId == existing.OrganizationId && s.RevokedAt == null, ct);
                    if (linkedSession is not null) linkedSession.RevokedAt = now;
                }
                _audit.Record(user.OrganizationId, "AUTH_REFRESH_BLOCKED_IDENTITY", "User", user.Id,
                    "Renouvellement refusé : identité liée suspendue, révoquée ou absente.", outcome: "Blocked",
                    actorNameOverride: $"{user.FirstName} {user.LastName}", actorRoleOverride: user.RoleId);
                await _db.SaveChangesAsync(ct);
                throw new UnauthorizedDomainException("Identité liée suspendue ou inactive.");
            }
        }

        if (!string.IsNullOrWhiteSpace(existing.SessionId))
        {
            var activeSession = await _db.AuthSessions.AsNoTracking()
                .AnyAsync(s => s.Id == existing.SessionId && s.OrganizationId == existing.OrganizationId && s.RevokedAt == null && s.ExpiresAt > now, ct);
            if (!activeSession)
                throw new UnauthorizedDomainException("Session révoquée ou expirée.");
        }

        var (session, newRaw) = await IssueSessionAsync(user, ipAddress, existing.SessionId, ct, existing);
        await _db.SaveChangesAsync(ct);
        return (session, newRaw);
    }

    public async Task LogoutAsync(string? rawRefreshToken, CancellationToken ct)
    {
        var now = _clock.UtcNow;
        string? resolvedSessionId = _tenant.SessionId;
        string? resolvedOrgId = _tenant.OrganizationId;
        string? resolvedUserId = _tenant.UserId;

        await using var tx = await _db.BeginTransactionAsync(ct);

        if (!string.IsNullOrWhiteSpace(rawRefreshToken))
        {
            var hash = _tokenService.HashToken(rawRefreshToken);
            var existing = await _db.RefreshTokens.IgnoreQueryFilters()
                .FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
            if (existing is not null)
            {
                if (existing.RevokedAt is null)
                    existing.RevokedAt = now;
                resolvedSessionId ??= existing.SessionId;
                resolvedOrgId ??= existing.OrganizationId;
                resolvedUserId ??= existing.UserId;
            }
        }

        if (!string.IsNullOrWhiteSpace(resolvedSessionId))
        {
            var sessionQuery = _db.AuthSessions.IgnoreQueryFilters()
                .Where(s => s.Id == resolvedSessionId);
            if (!string.IsNullOrWhiteSpace(resolvedOrgId))
                sessionQuery = sessionQuery.Where(s => s.OrganizationId == resolvedOrgId);

            var session = await sessionQuery.FirstOrDefaultAsync(ct);
            if (session is not null)
            {
                if (session.RevokedAt is null)
                    session.RevokedAt = now;

                var sessionTokens = await _db.RefreshTokens.IgnoreQueryFilters()
                    .Where(t => t.OrganizationId == session.OrganizationId && t.SessionId == session.Id && t.RevokedAt == null)
                    .ToListAsync(ct);
                foreach (var token in sessionTokens)
                    token.RevokedAt = now;

                resolvedOrgId ??= session.OrganizationId;
                resolvedUserId ??= session.UserId;
            }
        }

        if (!string.IsNullOrWhiteSpace(resolvedOrgId) && !string.IsNullOrWhiteSpace(resolvedUserId))
        {
            _audit.Record(resolvedOrgId, "AUTH_LOGOUT", "User", resolvedUserId,
                resolvedSessionId is not null ? $"Déconnexion de la session {resolvedSessionId}." : "Déconnexion.");
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task<AuthSessionDto> GetCurrentSessionAsync(CancellationToken ct)
    {
        if (_tenant.UserId is null || _tenant.OrganizationId is null)
            throw new UnauthorizedDomainException("Non authentifié.");

        var user = await _db.Users
            .Include(u => u.AllowedSites)
            .FirstOrDefaultAsync(u => u.Id == _tenant.UserId, ct)
            ?? throw new UnauthorizedDomainException("Utilisateur introuvable.");

        if (!user.Active) throw new ForbiddenException("Compte désactivé.");

        return await BuildSessionDtoAsync(user, _tenant.SessionId, ct);
    }

    public async Task ChangePasswordAsync(ChangePasswordRequest request, CancellationToken ct)
    {
        if (_tenant.UserId is null || _tenant.OrganizationId is null)
            throw new UnauthorizedDomainException("Non authentifié.");

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Id == _tenant.UserId, ct)
            ?? throw new NotFoundException("Utilisateur introuvable.");

        if (!_passwordHasher.Verify(request.CurrentPassword, user.PasswordHash))
            throw new BusinessRuleException("Le mot de passe actuel est incorrect.");

        user.PasswordHash = _passwordHasher.Hash(request.NewPassword);
        var now = _clock.UtcNow;
        var activeTokens = await _db.RefreshTokens
            .Where(t => t.UserId == user.Id && t.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var t in activeTokens) t.RevokedAt = now;

        var activeSessions = await _db.AuthSessions
            .Where(s => s.OrganizationId == user.OrganizationId && s.UserId == user.Id && s.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var s in activeSessions) s.RevokedAt = now;

        _audit.Record(user.OrganizationId, "AUTH_PASSWORD_CHANGED", "User", user.Id, "Mot de passe modifié.");
        await _db.SaveChangesAsync(ct);
    }

    private async Task<(AuthSessionDto Session, string RawRefresh)> IssueSessionAsync(
        User user, string? ipAddress, string? sessionId, CancellationToken ct, RefreshToken? rotatedFrom = null)
    {
        var (rawRefresh, refreshHash) = _tokenService.GenerateRefreshToken();
        var refreshId = $"rt-{Guid.NewGuid():N}";
        var newToken = new RefreshToken
        {
            Id = refreshId,
            UserId = user.Id,
            SessionId = sessionId,
            OrganizationId = user.OrganizationId,
            TokenHash = refreshHash,
            ExpiresAt = _clock.UtcNow.AddDays(7),
            CreatedAt = _clock.UtcNow,
            CreatedByIp = ipAddress
        };
        _db.RefreshTokens.Add(newToken);

        if (rotatedFrom is not null)
        {
            rotatedFrom.RevokedAt = _clock.UtcNow;
            rotatedFrom.ReplacedByTokenId = refreshId;
        }

        var session = await BuildSessionDtoAsync(user, sessionId, ct);
        return (session, rawRefresh);
    }

    private async Task<AuthSessionDto> BuildSessionDtoAsync(User user, string? sessionId, CancellationToken ct)
    {
        var role = await _db.Roles
            .Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == user.RoleId && r.OrganizationId == user.OrganizationId, ct);

        var org = await _db.Organizations.FirstAsync(o => o.Id == user.OrganizationId, ct);
        var permissions = role?.RolePermissions.Select(rp => rp.PermissionKey).ToArray() ?? Array.Empty<string>();
        var allowedSites = user.AllowedSites.Select(s => s.SiteId).ToArray();
        var accessToken = _tokenService.GenerateAccessToken(user, permissions, allowedSites, sessionId);

        var dto = new AuthUserDto(
            user.Id, user.OrganizationId, user.FirstName, user.LastName, user.Email,
            user.RoleId, role?.Name ?? user.RoleId, user.AllSitesAccess, allowedSites,
            user.DepartmentId, user.AvatarInitials, user.Title, permissions);

        return new AuthSessionDto(accessToken, dto, org);
    }
}
