using System.Security.Cryptography;
using Ayo.Application.Abstractions;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;
using OtpNet;

namespace Ayo.Application.Iam;

public sealed record TotpEnrollResponse(string EnrollmentId, string SecretBase32, string OtpAuthUri);
public sealed record VerifyTotpRequest(string EnrollmentId, string Code);
public sealed record TotpVerifyResponse(bool Verified, IReadOnlyList<string> RecoveryCodes);
public sealed record RegisterPasskeyRequest(string Label, string CredentialId, string PublicKey);

public sealed class IamAuthEnterpriseService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuthorizationEngine _authz;
    private readonly IPasswordHasher _hasher;
    private readonly IAuditService _audit;
    private readonly IClock _clock;
    private readonly ISecretProtector _secretProtector;

    public IamAuthEnterpriseService(
        IAppDbContext db,
        ITenantContext tenant,
        IAuthorizationEngine authz,
        IPasswordHasher hasher,
        IAuditService audit,
        IClock clock,
        ISecretProtector secretProtector)
    {
        _db = db;
        _tenant = tenant;
        _authz = authz;
        _hasher = hasher;
        _audit = audit;
        _clock = clock;
        _secretProtector = secretProtector;
    }

    private string RequireOrg() =>
        _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Contexte organisation requis.");

    private string RequireUser() =>
        _tenant.UserId ?? throw new UnauthorizedDomainException("Utilisateur authentifié requis.");

    private async Task<bool> IsSessionAdminAsync(string orgId, string userId, CancellationToken ct) =>
        await _authz.EvaluatePermissionAsync(orgId, userId, [PermissionKeys.IamAuthManage, PermissionKeys.UsersManage], _tenant.SessionId, ct);

    // --- SESSIONS (SEC-01: strict ownership unless admin) ---
    public async Task<IReadOnlyList<AuthSession>> ListSessionsAsync(string? userIdFilter, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var callerId = RequireUser();
        var isAdmin = await IsSessionAdminAsync(orgId, callerId, ct);

        if (!isAdmin)
        {
            if (!string.IsNullOrWhiteSpace(userIdFilter) && !string.Equals(userIdFilter, callerId, StringComparison.Ordinal))
                throw new ForbiddenException("Vous ne pouvez consulter que vos propres sessions.");
            userIdFilter = callerId;
        }

        var q = _db.AuthSessions.AsNoTracking().Where(s => s.OrganizationId == orgId);
        if (!string.IsNullOrWhiteSpace(userIdFilter))
            q = q.Where(s => s.UserId == userIdFilter);
        return await q.OrderByDescending(s => s.CreatedAt).Take(100).ToListAsync(ct);
    }

    public async Task RevokeSessionAsync(string sessionId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var callerId = RequireUser();
        var session = await _db.AuthSessions.FirstOrDefaultAsync(s => s.Id == sessionId && s.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Session introuvable.");

        if (!string.Equals(session.UserId, callerId, StringComparison.Ordinal))
        {
            var isAdmin = await IsSessionAdminAsync(orgId, callerId, ct);
            if (!isAdmin)
                throw new ForbiddenException("Vous ne pouvez révoquer que vos propres sessions.");
        }

        var now = _clock.UtcNow;
        if (session.RevokedAt is null)
            session.RevokedAt = now;

        var tokens = await _db.RefreshTokens
            .Where(t => t.OrganizationId == orgId && t.SessionId == session.Id && t.RevokedAt == null)
            .ToListAsync(ct);
        foreach (var t in tokens) t.RevokedAt = now;

        _audit.Record(orgId, "SESSION_REVOKED", "AuthSession", session.Id, $"Session {session.Id} révoquée.");
        await _db.SaveChangesAsync(ct);
    }

    // --- MFA (TOTP & PASSKEYS) ---
    public async Task<IReadOnlyList<object>> ListMyMfaAsync(CancellationToken ct)
    {
        var orgId = RequireOrg();
        var userId = RequireUser();
        return await _db.MfaEnrollments.AsNoTracking()
            .Where(m => m.OrganizationId == orgId && m.UserId == userId)
            .Select(m => (object)new { m.Id, m.FactorType, m.Label, m.Verified, m.Enabled, m.CreatedAt, m.LastUsedAt })
            .ToListAsync(ct);
    }

    public async Task<TotpEnrollResponse> EnrollTotpAsync(string? label, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var userId = RequireUser();
        var user = await _db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == userId && u.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Utilisateur introuvable.");

        var key = KeyGeneration.GenerateRandomKey(20);
        var base32 = Base32Encoding.ToString(key);

        var enrollment = new MfaEnrollment
        {
            Id = $"mfa-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            UserId = userId,
            FactorType = "TOTP",
            Label = string.IsNullOrWhiteSpace(label) ? "Authenticator App" : label.Trim(),
            SecretBase32 = _secretProtector.Protect(base32),
            Verified = false,
            Enabled = false,
            CreatedAt = _clock.UtcNow
        };
        _db.MfaEnrollments.Add(enrollment);
        await _db.SaveChangesAsync(ct);

        var uri = $"otpauth://totp/AYO:{Uri.EscapeDataString(user.Email)}?secret={base32}&issuer=AYO-Unified-IAM";
        return new TotpEnrollResponse(enrollment.Id, base32, uri);
    }

    public async Task<TotpVerifyResponse> VerifyAndEnableTotpAsync(VerifyTotpRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var userId = RequireUser();
        var enrollment = await _db.MfaEnrollments
            .FirstOrDefaultAsync(m => m.Id == req.EnrollmentId && m.OrganizationId == orgId && m.UserId == userId && m.FactorType == "TOTP", ct)
            ?? throw new NotFoundException("Enrôlement TOTP introuvable.");

        var rawSecret = _secretProtector.Unprotect(enrollment.SecretBase32 ?? string.Empty);
        var secretBytes = Base32Encoding.ToBytes(rawSecret);
        var totp = new Totp(secretBytes);
        if (!totp.VerifyTotp(req.Code.Trim(), out var timeStepMatched, new VerificationWindow(1, 1)))
            throw new BusinessRuleException("Code TOTP invalide.");

        if (enrollment.LastUsedTimeStep.HasValue && timeStepMatched <= enrollment.LastUsedTimeStep.Value)
            throw new BusinessRuleException("Ce code TOTP a déjà été utilisé.");

        enrollment.Verified = true;
        enrollment.Enabled = true;
        enrollment.LastUsedTimeStep = timeStepMatched;
        enrollment.LastUsedAt = _clock.UtcNow;

        // Replace any previous unused recovery codes for clean rotation
        var oldCodes = await _db.MfaRecoveryCodes
            .Where(r => r.OrganizationId == orgId && r.UserId == userId && r.UsedAt == null)
            .ToListAsync(ct);
        foreach (var old in oldCodes) old.UsedAt = _clock.UtcNow;

        var recoveryCodes = new List<string>();
        for (int i = 0; i < 6; i++)
        {
            var raw = Convert.ToHexString(RandomNumberGenerator.GetBytes(4)).ToUpperInvariant();
            recoveryCodes.Add(raw);
            _db.MfaRecoveryCodes.Add(new MfaRecoveryCode
            {
                Id = $"rec-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                UserId = userId,
                CodeHash = _hasher.Hash(raw),
                CreatedAt = _clock.UtcNow
            });
        }

        _audit.Record(orgId, "MFA_TOTP_ENABLED", "User", userId, "Authentification MFA TOTP activée.");
        await _db.SaveChangesAsync(ct);
        return new TotpVerifyResponse(true, recoveryCodes);
    }

    public async Task DisableMfaAsync(string enrollmentId, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var userId = RequireUser();
        var enrollment = await _db.MfaEnrollments
            .FirstOrDefaultAsync(m => m.Id == enrollmentId && m.OrganizationId == orgId && m.UserId == userId, ct)
            ?? throw new NotFoundException("Facteur MFA introuvable.");

        _db.MfaEnrollments.Remove(enrollment);

        var remainingTotp = await _db.MfaEnrollments
            .AnyAsync(m => m.OrganizationId == orgId && m.UserId == userId && m.Id != enrollmentId && m.FactorType == "TOTP" && m.Enabled, ct);
        if (!remainingTotp)
        {
            var unusedCodes = await _db.MfaRecoveryCodes
                .Where(r => r.OrganizationId == orgId && r.UserId == userId && r.UsedAt == null)
                .ToListAsync(ct);
            foreach (var rc in unusedCodes) rc.UsedAt = _clock.UtcNow;
        }

        _audit.Record(orgId, "MFA_DISABLED", "User", userId, $"Facteur MFA {enrollment.FactorType} supprimé.");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<object> RegisterPasskeyAsync(RegisterPasskeyRequest req, CancellationToken ct)
    {
        var orgId = RequireOrg();
        var userId = RequireUser();
        if (string.IsNullOrWhiteSpace(req.CredentialId) || string.IsNullOrWhiteSpace(req.PublicKey))
            throw new BusinessRuleException("CredentialId et PublicKey WebAuthn sont requis.");

        var enrollment = new MfaEnrollment
        {
            Id = $"mfa-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            UserId = userId,
            FactorType = "WebAuthn",
            Label = string.IsNullOrWhiteSpace(req.Label) ? "Passkey / Clé FIDO2" : req.Label.Trim(),
            CredentialId = req.CredentialId.Trim(),
            PublicKey = req.PublicKey.Trim(),
            Verified = true,
            Enabled = true,
            CreatedAt = _clock.UtcNow
        };
        _db.MfaEnrollments.Add(enrollment);
        _audit.Record(orgId, "PASSKEY_REGISTERED", "User", userId, $"Passkey {enrollment.Label} enregistrée.");
        await _db.SaveChangesAsync(ct);
        return new { enrollment.Id, enrollment.FactorType, enrollment.Label, enrollment.Verified, enrollment.Enabled };
    }
}
