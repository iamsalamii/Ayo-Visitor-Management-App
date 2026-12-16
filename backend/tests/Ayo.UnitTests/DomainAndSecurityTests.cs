using Ayo.Domain.Entities;
using Ayo.Domain.StateMachines;
using Ayo.Infrastructure.Security;
using Microsoft.Extensions.Configuration;

namespace Ayo.UnitTests;

public sealed class DomainAndSecurityTests
{
    [Fact]
    public void VisitStateMachine_EnforcesValidAndInvalidTransitions()
    {
        Assert.True(DomainStateMachines.CanTransitionVisit("Scheduled", "Checked-in").Ok);
        Assert.True(DomainStateMachines.CanTransitionVisit("Pending Approval", "Approved").Ok);
        Assert.True(DomainStateMachines.CanTransitionVisit("Checked-in", "Checked-out").Ok);
        Assert.False(DomainStateMachines.CanTransitionVisit("Checked-out", "Checked-in").Ok);
        Assert.True(DomainStateMachines.CanTransitionVisit("Checked-out", "Checked-in", allowCorrection: true).Ok);
        Assert.False(DomainStateMachines.CanTransitionVisit("Cancelled", "Checked-in").Ok);
    }

    [Fact]
    public void InvitationBadgeIncidentStateMachines_EnforceRules()
    {
        Assert.True(DomainStateMachines.CanTransitionInvitation("Prepared", "Used").Ok);
        Assert.False(DomainStateMachines.CanTransitionInvitation("Cancelled", "Prepared").Ok);
        Assert.True(DomainStateMachines.CanTransitionBadge("Available", "Assigned").Ok);
        Assert.False(DomainStateMachines.CanTransitionBadge("Lost", "Assigned").Ok);
        Assert.True(DomainStateMachines.CanTransitionIncident("Open", "Under Review").Ok);
        Assert.False(DomainStateMachines.CanTransitionIncident("Closed", "Open").Ok);
    }

    [Fact]
    public void DurationAndOverdue_CalculateDeterministically()
    {
        var start = DateTimeOffset.Parse("2026-11-15T08:00:00Z");
        var end = DateTimeOffset.Parse("2026-11-15T09:45:00Z");
        Assert.Equal(105, DomainStateMachines.CalculateDurationMinutes(start, end));

        var overdueVisit = new Visit
        {
            Status = "Checked-in",
            ActualCheckInAt = DateTimeOffset.Parse("2026-11-15T07:30:00Z"),
            ExpectedDurationMinutes = 90
        };
        Assert.True(DomainStateMachines.IsVisitOverdue(overdueVisit, DateTimeOffset.Parse("2026-11-15T10:48:00Z")));

        var okVisit = new Visit
        {
            Status = "Checked-in",
            ActualCheckInAt = DateTimeOffset.Parse("2026-11-15T10:00:00Z"),
            ExpectedDurationMinutes = 120
        };
        Assert.False(DomainStateMachines.IsVisitOverdue(okVisit, DateTimeOffset.Parse("2026-11-15T10:48:00Z")));
    }

    [Fact]
    public void AccessRestriction_MatchesAllSitesAndSiteSpecificScopes()
    {
        var restrictions = new List<AccessRestriction>
        {
            new() { Id = "r1", VisitorId = "vis-7", Scope = "All Sites", StartDate = "2026-10-01", Active = true },
            new() { Id = "r2", VisitorId = "vis-8", Scope = "Site Specific", SiteId = "site-lyon", StartDate = "2026-10-01", EndDate = "2026-12-31", Active = true }
        };

        Assert.NotNull(DomainStateMachines.FindActiveRestriction("vis-7", "site-paris", restrictions, "2026-11-15"));
        Assert.Null(DomainStateMachines.FindActiveRestriction("vis-8", "site-paris", restrictions, "2026-11-15"));
        Assert.NotNull(DomainStateMachines.FindActiveRestriction("vis-8", "site-lyon", restrictions, "2026-11-15"));
    }

    [Fact]
    public void PasswordHasher_HashesAndVerifiesSecurely()
    {
        var hasher = new Pbkdf2PasswordHasher();
        var hash1 = hasher.Hash("StrongPass!2026");
        var hash2 = hasher.Hash("StrongPass!2026");

        Assert.NotEqual(hash1, hash2); // unique random salt
        Assert.True(hasher.Verify("StrongPass!2026", hash1));
        Assert.False(hasher.Verify("WrongPass", hash1));
    }

    [Fact]
    public void QrTokenService_GeneratesOpaqueNonPredictableTokens()
    {
        var cfg = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?> { ["Qr:HmacKey"] = "unit-test-hmac-secret-key-at-least-32-chars!" })
            .Build();
        var svc = new HmacQrTokenService(cfg);

        var (raw1, hash1, _) = svc.GenerateQrToken("inv-1", "org-1");
        var (raw2, hash2, _) = svc.GenerateQrToken("inv-1", "org-1");

        Assert.NotEqual(raw1, raw2);
        Assert.NotEqual(hash1, hash2);
        Assert.Equal(hash1, svc.HashQrToken(raw1));
        Assert.DoesNotContain("org-1", raw1);
        Assert.DoesNotContain("inv-1", raw1);
    }

    [Fact]
    public void DataProtectionSecretProtector_EncryptsWithPrefix_And_RejectsTamperedOrPlaintext()
    {
        var provider = Microsoft.AspNetCore.DataProtection.DataProtectionProvider.Create("Ayo.UnitTests");
        var protector = new DataProtectionSecretProtector(provider);

        var cipher = protector.Protect("JBSWY3DPEHPK3PXP");
        Assert.StartsWith(DataProtectionSecretProtector.Prefix, cipher);
        Assert.True(protector.IsProtected(cipher));
        Assert.Equal("JBSWY3DPEHPK3PXP", protector.Unprotect(cipher));

        Assert.ThrowsAny<System.Security.Cryptography.CryptographicException>(() => protector.Unprotect("JBSWY3DPEHPK3PXP"));
        Assert.ThrowsAny<System.Security.Cryptography.CryptographicException>(() => protector.Unprotect("enc:v1:corrupted-payload"));
    }

    [Fact]
    public void DataProtectionSecretProtector_MigratesLegacySecretsIdempotently()
    {
        var provider = Microsoft.AspNetCore.DataProtection.DataProtectionProvider.Create("Ayo.UnitTests");
        var protector = new DataProtectionSecretProtector(provider);

        var migratedFromPlain = protector.MigrateToProtected("JBSWY3DPEHPK3PXP");
        Assert.True(protector.IsProtected(migratedFromPlain));
        Assert.Equal("JBSWY3DPEHPK3PXP", protector.Unprotect(migratedFromPlain));
        Assert.Equal(migratedFromPlain, protector.MigrateToProtected(migratedFromPlain));
    }
}
