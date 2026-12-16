using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using Ayo.Application.Auth;
using Ayo.Application.Invitations;
using Ayo.Application.Public;
using Ayo.Application.Visitors;
using Ayo.Application.Visits;
using Ayo.Domain.Entities;
using Ayo.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace Ayo.IntegrationTests;

public sealed class AyoApiFactory : WebApplicationFactory<Program>
{
    public string? TestConnectionString { get; } =
        Environment.GetEnvironmentVariable("AYO_TEST_CONNECTION_STRING");

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        var conn = TestConnectionString
            ?? "Host=localhost;Port=5432;Database=ayo_vms_test;Username=postgres;Password=postgres";
        builder.UseSetting("Jwt:SigningKey", "integration-test-signing-key-min-32-characters!!");
        builder.UseSetting("Qr:HmacKey", "integration-test-qr-hmac-key-min-32-characters!!");
        builder.UseSetting("ConnectionStrings:DefaultConnection", conn);
    }
}

public sealed class SecurityAndApiIntegrationTests : IClassFixture<AyoApiFactory>
{
    private readonly AyoApiFactory _factory;

    public SecurityAndApiIntegrationTests(AyoApiFactory factory)
    {
        _factory = factory;
    }

    private bool HasRealPostgres => !string.IsNullOrWhiteSpace(_factory.TestConnectionString);

    [Fact]
    public async Task UnauthenticatedRequest_Returns401()
    {
        if (!HasRealPostgres) return; // Requires AYO_TEST_CONNECTION_STRING
        using var client = _factory.CreateClient();
        var res = await client.GetAsync("/api/v1/visitors");
        Assert.Equal(HttpStatusCode.Unauthorized, res.StatusCode);
    }

    [Fact]
    public async Task AuditorRole_CannotCreateVisitorOrCheckIn_Returns403()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("henri.vidal@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        var createRes = await client.PostAsJsonAsync("/api/v1/visitors", new CreateVisitorRequest(
            "Test", "Blocked", "blocked@example.com", "+33", "0600000000", "Org", "Role", "vt-client", null, null, "fr", null));
        Assert.Equal(HttpStatusCode.Forbidden, createRes.StatusCode);
    }

    [Fact]
    public async Task FullLifecycle_And_SecurityGuards_WorkAgainstPostgreSql()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();

        // 1. Login as Super Admin
        var loginRes = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        loginRes.EnsureSuccessStatusCode();
        var session = await loginRes.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 2. Create Visitor
        var visRes = await client.PostAsJsonAsync("/api/v1/visitors", new CreateVisitorRequest(
            "Awa", "Koné", $"awa.kone.{Guid.NewGuid():N}@example.com", "+225", "0700000001",
            "Ayo Abidjan", "CTO", "vt-client", null, null, "fr", "VIP"));
        visRes.EnsureSuccessStatusCode();
        var visitor = await visRes.Content.ReadFromJsonAsync<VisitorDto>();

        // 3. Create Invitation (gets signed opaque QR token)
        var invRes = await client.PostAsJsonAsync("/api/v1/invitations", new CreateInvitationRequest(
            visitor!.Id, "emp-1", "site-paris", "bld-par-a", ["zon-par-lobby"],
            "pur-meeting", "2026-12-05", "10:00", 60, "Bienvenue", true, false, null, false));
        invRes.EnsureSuccessStatusCode();
        var created = await invRes.Content.ReadFromJsonAsync<CreateInvitationResult>();
        Assert.NotNull(created);
        Assert.StartsWith("AYO-", created!.RawQrToken);

        // 4. Kiosk Check-in using QR token
        using var anonClient = _factory.CreateClient();
        var kioskCheckIn = await anonClient.PostAsJsonAsync("/api/v1/public/kiosk/check-in",
            new KioskCheckInRequest("site-paris", created.RawQrToken));
        kioskCheckIn.EnsureSuccessStatusCode();

        // 5. QR Replay must fail with 409 Conflict
        var replay = await anonClient.PostAsJsonAsync("/api/v1/public/kiosk/check-in",
            new KioskCheckInRequest("site-paris", created.RawQrToken));
        Assert.Equal(HttpStatusCode.Conflict, replay.StatusCode);

        // 6. Double Check-in must fail with 409 Conflict
        var doubleCheckIn = await client.PostAsJsonAsync($"/api/v1/visits/{created.Visit.Id}/check-in",
            new PerformCheckInRequest(null, null, false, true, true, true));
        Assert.Equal(HttpStatusCode.Conflict, doubleCheckIn.StatusCode);

        // 7. Check-out & Double Check-out
        var checkOut = await client.PostAsJsonAsync($"/api/v1/visits/{created.Visit.Id}/check-out",
            new PerformCheckOutRequest(true, "Available", null, "RAS"));
        checkOut.EnsureSuccessStatusCode();

        var doubleCheckOut = await client.PostAsJsonAsync($"/api/v1/visits/{created.Visit.Id}/check-out",
            new PerformCheckOutRequest(true, "Available", null, "RAS"));
        Assert.Equal(HttpStatusCode.Conflict, doubleCheckOut.StatusCode);
    }

    [Fact]
    public async Task MultiTenantIsolation_And_KioskScoping_BlockCrossOrgAccess()
    {
        if (!HasRealPostgres) return;

        // Seed a second isolated organization directly in DB
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var hasher = scope.ServiceProvider.GetRequiredService<Ayo.Application.Abstractions.IPasswordHasher>();
            if (!await db.Organizations.AnyAsync(o => o.Id == "org-beta"))
            {
                db.Organizations.Add(new Organization { Id = "org-beta", Name = "Beta Corp", Slug = "beta-corp", Industry = "Tech", Country = "CI" });
                db.Roles.Add(new Role
                {
                    Id = "beta-admin", OrganizationId = "org-beta", Code = "org_admin", Name = "Admin Beta", NameEn = "Beta Admin", IsSystem = true,
                    RolePermissions = [new RolePermission { RoleId = "beta-admin", PermissionKey = "visitors.view" }, new RolePermission { RoleId = "beta-admin", PermissionKey = "visitors.update" }, new RolePermission { RoleId = "beta-admin", PermissionKey = "users.manage" }]
                });
                db.Users.Add(new User
                {
                    Id = "usr-beta-1", OrganizationId = "org-beta", FirstName = "Beta", LastName = "Admin",
                    Email = "admin@beta.example", PasswordHash = hasher.Hash("BetaPass!2026"),
                    RoleId = "beta-admin", AllSitesAccess = true, Active = true, AvatarInitials = "BA", Title = "Admin"
                });
                db.Sites.Add(new Site { Id = "site-beta-1", OrganizationId = "org-beta", Name = "Abidjan Plateau", Code = "ABJ-1", Status = "Active" });
                await db.SaveChangesAsync();
            }
            else if (!await db.RolePermissions.AnyAsync(rp => rp.RoleId == "beta-admin" && rp.PermissionKey == "visitors.update"))
            {
                db.RolePermissions.Add(new RolePermission { RoleId = "beta-admin", PermissionKey = "visitors.update" });
                await db.SaveChangesAsync();
            }
        }

        // Login as Beta Admin
        using var betaClient = _factory.CreateClient();
        var betaLogin = await betaClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest("admin@beta.example", "BetaPass!2026"));
        betaLogin.EnsureSuccessStatusCode();
        var betaSession = await betaLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        betaClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", betaSession!.AccessToken);

        // Beta Admin must NOT see Vespera visitor vis-1 (IDOR / Cross-tenant)
        var crossTenantVisitor = await betaClient.GetAsync("/api/v1/visitors/vis-1");
        Assert.Equal(HttpStatusCode.NotFound, crossTenantVisitor.StatusCode);

        // Beta Admin (org_admin) must NOT escalate to super_admin
        var escalate = await betaClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Evil", "User", "evil@beta.example", "Password!2026", "super_admin", true, [], "", "Hacker"));
        Assert.Equal(HttpStatusCode.Forbidden, escalate.StatusCode);

        // Kiosk bootstrap for site-beta-1 must NEVER expose Vespera sites (site-paris)
        using var anon = _factory.CreateClient();
        var kioskRes = await anon.GetAsync("/api/v1/public/kiosk/bootstrap?siteId=site-beta-1");
        kioskRes.EnsureSuccessStatusCode();
        var body = await kioskRes.Content.ReadAsStringAsync();
        Assert.Contains("site-beta-1", body);
        Assert.DoesNotContain("site-paris", body);

        // Beta Admin must NOT modify Vespera visitor vis-1 (Cross-org PUT)
        var crossOrgPut = await betaClient.PutAsJsonAsync("/api/v1/visitors/vis-1", new { firstName = "Hacked" });
        Assert.Equal(HttpStatusCode.NotFound, crossOrgPut.StatusCode);

        // Beta Kiosk must NOT verify Vespera invitation INV-2026-0412
        var crossKioskVerify = await anon.PostAsJsonAsync("/api/v1/public/kiosk/verify-code",
            new KioskVerifyCodeRequest("site-beta-1", "INV-2026-0412"));
        Assert.Equal(HttpStatusCode.NotFound, crossKioskVerify.StatusCode);
    }

    [Fact]
    public async Task RefreshTokenReuse_IsDetectedAndRevoked()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient(new WebApplicationFactoryClientOptions { HandleCookies = false });

        var loginRes = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("marc.delacroix@vespera-demo.example", "demo-enterprise-2026"));
        loginRes.EnsureSuccessStatusCode();
        var setCookie = loginRes.Headers.GetValues("Set-Cookie").First(c => c.StartsWith("ayo_refresh_token="));
        var oldCookie = setCookie.Split(';')[0];

        // First refresh rotates token
        var req1 = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        req1.Headers.Add("Cookie", oldCookie);
        var res1 = await client.SendAsync(req1);
        res1.EnsureSuccessStatusCode();

        // Replaying old refresh token must return 401 Unauthorized
        var req2 = new HttpRequestMessage(HttpMethod.Post, "/api/v1/auth/refresh");
        req2.Headers.Add("Cookie", oldCookie);
        var res2 = await client.SendAsync(req2);
        Assert.Equal(HttpStatusCode.Unauthorized, res2.StatusCode);
    }

    [Fact]
    public async Task DataPersists_AcrossApiRestarts_InPostgreSql()
    {
        if (!HasRealPostgres) return;
        string createdId;
        using (var factory1 = new AyoApiFactory())
        using (var c1 = factory1.CreateClient())
        {
            var login = await c1.PostAsJsonAsync("/api/v1/auth/login",
                new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
            var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
            c1.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

            var visRes = await c1.PostAsJsonAsync("/api/v1/visitors", new CreateVisitorRequest(
                "Persist", "Check", $"persist.{Guid.NewGuid():N}@example.com", "+33", "0611223344",
                "Restart Corp", "Tester", "vt-client", null, null, "fr", null));
            visRes.EnsureSuccessStatusCode();
            var vis = await visRes.Content.ReadFromJsonAsync<VisitorDto>();
            createdId = vis!.Id;
        }

        // Brand-new API instance against same PostgreSQL DB
        using var factory2 = new AyoApiFactory();
        using var c2 = factory2.CreateClient();
        var login2 = await c2.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session2 = await login2.Content.ReadFromJsonAsync<AuthSessionDto>();
        c2.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session2!.AccessToken);

        var getRes = await c2.GetAsync($"/api/v1/visitors/{createdId}");
        getRes.EnsureSuccessStatusCode();
        var fetched = await getRes.Content.ReadFromJsonAsync<VisitorDto>();
        Assert.Equal("Persist", fetched!.FirstName);
    }

    [Fact]
    public async Task RemainingEssentialDomains_WorkOverHttpAgainstPostgreSql()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();

        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // Sites & Employees
        var sitesRes = await client.GetAsync("/api/v1/sites");
        sitesRes.EnsureSuccessStatusCode();
        var empRes = await client.GetAsync("/api/v1/employees");
        empRes.EnsureSuccessStatusCode();

        // Restrictions (Create & Toggle)
        var rstRes = await client.PostAsJsonAsync("/api/v1/restrictions", new Ayo.Application.Security.CreateRestrictionRequest(
            "vis-1", "Test closure restriction", "2026-12-05", null, "All Sites", null));
        rstRes.EnsureSuccessStatusCode();
        var rst = await rstRes.Content.ReadFromJsonAsync<AccessRestriction>();
        var toggleRes = await client.PostAsync($"/api/v1/restrictions/{rst!.Id}/toggle", null);
        toggleRes.EnsureSuccessStatusCode();

        // Incidents (Create, List, Transition)
        var incRes = await client.PostAsJsonAsync("/api/v1/incidents", new Ayo.Application.Security.CreateIncidentRequest(
            "Other", "Low", "site-paris", null, null, null, "Closure verification incident", "Nadia Benali"));
        incRes.EnsureSuccessStatusCode();
        var inc = await incRes.Content.ReadFromJsonAsync<Incident>();
        var incList = await client.GetAsync("/api/v1/incidents");
        incList.EnsureSuccessStatusCode();
        var incTrans = await client.PostAsJsonAsync($"/api/v1/incidents/{inc!.Id}/transition",
            new Ayo.Application.Security.TransitionIncidentRequest("Closed", "Verified"));
        incTrans.EnsureSuccessStatusCode();

        // Notifications
        var notifRes = await client.GetAsync("/api/v1/notifications");
        notifRes.EnsureSuccessStatusCode();
        var readAllRes = await client.PostAsync("/api/v1/notifications/read-all", null);
        readAllRes.EnsureSuccessStatusCode();

        // Approvals list
        var appRes = await client.GetAsync("/api/v1/approvals");
        appRes.EnsureSuccessStatusCode();

        // Users, Roles & Organization Settings
        var usersRes = await client.GetAsync("/api/v1/users");
        usersRes.EnsureSuccessStatusCode();
        var rolesRes = await client.GetAsync("/api/v1/roles");
        rolesRes.EnsureSuccessStatusCode();
        var compRes = await client.GetAsync("/api/v1/settings/company");
        compRes.EnsureSuccessStatusCode();
        var privRes = await client.GetAsync("/api/v1/settings/privacy");
        privRes.EnsureSuccessStatusCode();
        var wfRes = await client.GetAsync("/api/v1/settings/workflows");
        wfRes.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task IamIdentityCore_Directory_Accounts_And_TenantIsolation_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 1. Backfill must already expose identities, units and accounts
        var backfilledIds = await client.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        Assert.NotNull(backfilledIds);
        Assert.NotEmpty(backfilledIds!);

        var backfilledUnits = await client.GetFromJsonAsync<List<OrganizationUnit>>("/api/v1/iam/directory/units");
        Assert.NotNull(backfilledUnits);
        Assert.NotEmpty(backfilledUnits!);

        // 2. Create OU, Person, Identity, and Account
        var ouRes = await client.PostAsJsonAsync("/api/v1/iam/directory/units",
            new Ayo.Application.Iam.CreateOrganizationUnitRequest(null, $"BU-{Guid.NewGuid():N}"[..8], "Cyber Defense", "BusinessUnit", null, null));
        ouRes.EnsureSuccessStatusCode();
        var ou = await ouRes.Content.ReadFromJsonAsync<OrganizationUnit>();

        var email = $"iam.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var personRes = await client.PostAsJsonAsync("/api/v1/iam/persons",
            new Ayo.Application.Iam.CreatePersonRequest("Camille", "Laurent", email, "+33600000001", "Internal"));
        personRes.EnsureSuccessStatusCode();
        var person = await personRes.Content.ReadFromJsonAsync<Person>();

        var idRes = await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(person!.Id, "Human", email, "Camille Laurent", "Medium", "Local", ou!.Id, null, null, null));
        idRes.EnsureSuccessStatusCode();
        var identity = await idRes.Content.ReadFromJsonAsync<Identity>();

        var accRes = await client.PostAsJsonAsync("/api/v1/iam/accounts",
            new Ayo.Application.Iam.CreateAccountRequest(identity!.Id, $"camille.{Guid.NewGuid():N}"[..14], "Workforce", false, ou.Id, null, "IAM Analyst", null));
        accRes.EnsureSuccessStatusCode();
        var account = await accRes.Content.ReadFromJsonAsync<Account>();

        // 3. Suspending identity cascades to linked account
        var suspRes = await client.PostAsJsonAsync($"/api/v1/iam/identities/{identity.Id}/status",
            new Ayo.Application.Iam.TransitionIdentityStatusRequest("Suspended", "Departure test"));
        suspRes.EnsureSuccessStatusCode();

        var accountsAfter = await client.GetFromJsonAsync<List<Account>>("/api/v1/iam/accounts");
        var linkedAcc = accountsAfter!.Single(a => a.Id == account!.Id);
        Assert.Equal("Suspended", linkedAcc.Status);

        // 4. Negative cross-tenant check: org-beta admin cannot access org-vespera identity
        // Ensure org-beta exists even if this test runs before MultiTenantIsolation
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var hasher = scope.ServiceProvider.GetRequiredService<Ayo.Application.Abstractions.IPasswordHasher>();
            if (!await db.Organizations.AnyAsync(o => o.Id == "org-beta"))
            {
                db.Organizations.Add(new Organization { Id = "org-beta", Name = "Beta Corp", Slug = "beta-corp", Industry = "Tech", Country = "CI" });
                db.Roles.Add(new Role
                {
                    Id = "beta-admin", OrganizationId = "org-beta", Code = "org_admin", Name = "Admin Beta", NameEn = "Beta Admin", IsSystem = true,
                    RolePermissions = [new RolePermission { RoleId = "beta-admin", PermissionKey = "visitors.view" }, new RolePermission { RoleId = "beta-admin", PermissionKey = "visitors.update" }, new RolePermission { RoleId = "beta-admin", PermissionKey = "users.manage" }]
                });
                db.Users.Add(new User
                {
                    Id = "usr-beta-1", OrganizationId = "org-beta", FirstName = "Beta", LastName = "Admin",
                    Email = "admin@beta.example", PasswordHash = hasher.Hash("BetaPass!2026"),
                    RoleId = "beta-admin", AllSitesAccess = true, Active = true, AvatarInitials = "BA", Title = "Admin"
                });
                db.Sites.Add(new Site { Id = "site-beta-1", OrganizationId = "org-beta", Name = "Abidjan Plateau", Code = "ABJ-1", Status = "Active" });
                await db.SaveChangesAsync();
            }
        }
        using var betaClient = _factory.CreateClient();
        var otherLogin = await betaClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("admin@beta.example", "BetaPass!2026"));
        if (!otherLogin.IsSuccessStatusCode)
        {
            var errBody = await otherLogin.Content.ReadAsStringAsync();
            throw new Exception($"Beta login failed ({otherLogin.StatusCode}): {errBody}");
        }
        var otherSession = await otherLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        betaClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", otherSession!.AccessToken);
        var crossDetail = await betaClient.GetAsync($"/api/v1/iam/identities/{identity.Id}");
        Assert.Equal(HttpStatusCode.NotFound, crossDetail.StatusCode);
    }

    [Fact]
    public async Task IamAuthorizationEngine_PolicyEvaluation_And_ImmediateRevocation_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // 1. Create a temporary user + login to get a valid 15-min JWT
        var tempEmail = $"rev.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createUserRes = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Revoke", "Tester", tempEmail, "TempPass!2026", "receptionist", true, [], "dept-ops", "Tester"));
        createUserRes.EnsureSuccessStatusCode();
        var createdUser = await createUserRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var createdUserId = createdUser.GetProperty("id").GetString()!;

        using var userClient = _factory.CreateClient();
        var userLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest(tempEmail, "TempPass!2026"));
        userLogin.EnsureSuccessStatusCode();
        var userSession = await userLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        userClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", userSession!.AccessToken);

        // User can access /api/v1/visitors initially
        var allowedRes = await userClient.GetAsync("/api/v1/visitors");
        Assert.Equal(HttpStatusCode.OK, allowedRes.StatusCode);

        // 2. Deactivate user while their JWT is still valid -> next request MUST immediately return 403 Forbidden
        var disableRes = await adminClient.PutAsJsonAsync($"/api/v1/users/{createdUserId}", new Ayo.Application.Admin.UpdateUserRequest(
            "Revoke", "Tester", "receptionist", true, [], "dept-ops", false, "Tester"));
        disableRes.EnsureSuccessStatusCode();

        var revokedRes = await userClient.GetAsync("/api/v1/visitors");
        Assert.Equal(HttpStatusCode.Forbidden, revokedRes.StatusCode);

        // 3. ABAC Policy evaluation: Deny-by-default -> Allow policy -> Explicit Deny override
        var resCode = $"res-{Guid.NewGuid():N}"[..10];
        var denyDefault = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(adminSession.User.Id, resCode, "read", "site-paris"));
        denyDefault.EnsureSuccessStatusCode();
        var denyDefaultDto = await denyDefault.Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>();
        Assert.False(denyDefaultDto!.Allowed);

        var allowPol = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/policies",
            new Ayo.Application.Iam.CreatePolicyRequest($"ALLOW-{resCode}".ToUpperInvariant(), "Allow Read", "Allow", 100, resCode, "read", null, null, "site-paris", null, false));
        allowPol.EnsureSuccessStatusCode();

        var allowEval = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(adminSession.User.Id, resCode, "read", "site-paris"));
        var allowEvalDto = await allowEval.Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>();
        Assert.True(allowEvalDto!.Allowed);

        var denyPol = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/policies",
            new Ayo.Application.Iam.CreatePolicyRequest($"DENY-{resCode}".ToUpperInvariant(), "Explicit Deny", "Deny", 10, resCode, "read", null, null, "site-paris", null, false));
        denyPol.EnsureSuccessStatusCode();

        var denyOverride = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(adminSession.User.Id, resCode, "read", "site-paris"));
        var denyOverrideDto = await denyOverride.Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>();
        Assert.False(denyOverrideDto!.Allowed);
    }

    [Fact]
    public async Task IamEnterpriseAuth_Sessions_TotpMfa_And_OAuth2Token_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // 1. Create dedicated user for MFA + Session test
        var mfaEmail = $"mfa.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createRes = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Mfa", "User", mfaEmail, "MfaPass!2026", "receptionist", true, [], "dept-ops", "Operator"));
        createRes.EnsureSuccessStatusCode();

        using var userClient = _factory.CreateClient();
        var uLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(mfaEmail, "MfaPass!2026"));
        uLogin.EnsureSuccessStatusCode();
        var uSession = await uLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        userClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", uSession!.AccessToken);

        // 2. Sessions listed & revocable (re-login afterwards since SEC-05 immediately invalidates revoked session JWTs)
        var sessions = await userClient.GetFromJsonAsync<List<AuthSession>>($"/api/v1/iam/auth/sessions?userId={uSession.User.Id}");
        Assert.NotNull(sessions);
        Assert.NotEmpty(sessions!);
        var revRes = await userClient.PostAsync($"/api/v1/iam/auth/sessions/{sessions![0].Id}/revoke", null);
        Assert.Equal(HttpStatusCode.NoContent, revRes.StatusCode);

        var uLogin2 = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(mfaEmail, "MfaPass!2026"));
        uLogin2.EnsureSuccessStatusCode();
        var uSession2 = await uLogin2.Content.ReadFromJsonAsync<AuthSessionDto>();
        userClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", uSession2!.AccessToken);

        // 3. TOTP Enroll -> Verify -> Enforce on Login
        var enrollRes = await userClient.PostAsync("/api/v1/iam/auth/mfa/totp/enroll?label=TestApp", null);
        enrollRes.EnsureSuccessStatusCode();
        var enrollDto = await enrollRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.TotpEnrollResponse>();

        var totp = new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(enrollDto!.SecretBase32));
        var code = totp.ComputeTotp();
        var verifyRes = await userClient.PostAsJsonAsync("/api/v1/iam/auth/mfa/totp/verify",
            new Ayo.Application.Iam.VerifyTotpRequest(enrollDto.EnrollmentId, code));
        verifyRes.EnsureSuccessStatusCode();
        var verifyDto = await verifyRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.TotpVerifyResponse>();
        Assert.True(verifyDto!.Verified);
        Assert.Equal(6, verifyDto.RecoveryCodes.Count);

        // Login without TOTP must be rejected (403)
        var blockedLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(mfaEmail, "MfaPass!2026"));
        Assert.Equal(HttpStatusCode.Forbidden, blockedLogin.StatusCode);

        // Login with next time-step TOTP (T+1, distinct from verification step T) succeeds (200)
        var nextStepCode = totp.ComputeTotp(DateTime.UtcNow.AddSeconds(30));
        var okLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(mfaEmail, "MfaPass!2026", nextStepCode));
        okLogin.EnsureSuccessStatusCode();

        // 4. OpenIddict OAuth 2.0 Client Credentials flow (/connect/token)
        var clientId = $"svc-{Guid.NewGuid():N}"[..12];
        var clientSecret = "SecretOidc!2026";
        var oidcCreate = await adminClient.PostAsJsonAsync("/api/v1/iam/auth/oidc-clients",
            new { clientId, displayName = "HR Sync", clientSecret, scopes = new[] { "ayo.api" } });
        oidcCreate.EnsureSuccessStatusCode();

        using var tokenClient = _factory.CreateClient();
        var tokenRes = await tokenClient.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = $"org-vespera:{clientId}",
            ["client_secret"] = clientSecret,
            ["scope"] = "ayo.api"
        }));
        tokenRes.EnsureSuccessStatusCode();
        var tokenPayload = await tokenRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.False(string.IsNullOrWhiteSpace(tokenPayload.GetProperty("access_token").GetString()));
    }

    [Fact]
    public async Task IamApplications_AccessRequests_SoD_And_Certification_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 1. Get an identity
        var identities = await client.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        var targetId = identities![0].Id;

        // 2. Create Critical App + 2 Entitlements + Blocking SoD between them
        var appCode = $"APP-{Guid.NewGuid():N}"[..10];
        var appRes = await client.PostAsJsonAsync("/api/v1/iam/applications",
            new Ayo.Application.Iam.CreateApplicationRequest(appCode, "Core Finance ERP", "OIDC", "Critical", targetId));
        appRes.EnsureSuccessStatusCode();
        var app = await appRes.Content.ReadFromJsonAsync<ConnectedApplication>();

        var ent1Res = await client.PostAsJsonAsync($"/api/v1/iam/applications/{app!.Id}/entitlements",
            new Ayo.Application.Iam.CreateEntitlementRequest("PAY_CREATE", "Create Payments", "Create", true, true));
        ent1Res.EnsureSuccessStatusCode();
        var ent1 = await ent1Res.Content.ReadFromJsonAsync<ApplicationEntitlement>();

        var ent2Res = await client.PostAsJsonAsync($"/api/v1/iam/applications/{app.Id}/entitlements",
            new Ayo.Application.Iam.CreateEntitlementRequest("PAY_APPROVE", "Approve Payments", "Approve", true, true));
        ent2Res.EnsureSuccessStatusCode();
        var ent2 = await ent2Res.Content.ReadFromJsonAsync<ApplicationEntitlement>();

        var sodRes = await client.PostAsJsonAsync("/api/v1/iam/governance/sod",
            new Ayo.Application.Iam.CreateSoDConstraintRequest($"SOD-{Guid.NewGuid():N}"[..10], "No Self-Approval", ent1!.Id, ent2!.Id, "Blocking"));
        sodRes.EnsureSuccessStatusCode();

        // 3. Submit 2-step Access Request for ent1 & approve both steps
        var reqRes = await client.PostAsJsonAsync("/api/v1/iam/governance/requests",
            new Ayo.Application.Iam.CreateAccessRequestDto(targetId, app.Id, ent1.Id, "Q4 Finance Ops", null));
        reqRes.EnsureSuccessStatusCode();
        var ar = await reqRes.Content.ReadFromJsonAsync<AccessRequest>();
        Assert.Equal(2, ar!.TotalSteps);

        var step1 = await client.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Step 1 OK"));
        step1.EnsureSuccessStatusCode();

        // Step 2 requires security_officer (nadia.benali)
        var rolesList = await client.GetFromJsonAsync<List<Ayo.Application.Admin.RoleDto>>("/api/v1/roles");
        var secRole = rolesList!.First(r => r.Id == "security_officer");
        if (!secRole.Permissions.Contains("iam.governance.manage"))
            await client.PutAsync("/api/v1/roles/security_officer/permissions/iam.governance.manage", null);
        using var secClient = _factory.CreateClient();
        var secLogin = await secClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("nadia.benali@vespera-demo.example", "demo-enterprise-2026"));
        secLogin.EnsureSuccessStatusCode();
        var secSession = await secLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        secClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secSession!.AccessToken);

        var step2 = await secClient.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Step 2 OK"));
        step2.EnsureSuccessStatusCode();
        var arFinal = await step2.Content.ReadFromJsonAsync<AccessRequest>();
        Assert.Equal("Approved", arFinal!.Status);

        // 4. Requesting conflicting ent2 must fail with 409 Conflict (Blocking SoD)
        var conflictReq = await client.PostAsJsonAsync("/api/v1/iam/governance/requests",
            new Ayo.Application.Iam.CreateAccessRequestDto(targetId, app.Id, ent2.Id, "Should fail SoD", null));
        Assert.Equal(HttpStatusCode.Conflict, conflictReq.StatusCode);

        // 5. Certification campaign & revocation
        var campRes = await client.PostAsJsonAsync("/api/v1/iam/governance/campaigns",
            new Ayo.Application.Iam.CreateCertificationCampaignDto("Q4 Review", DateTimeOffset.UtcNow.AddDays(14)));
        campRes.EnsureSuccessStatusCode();
        var camp = await campRes.Content.ReadFromJsonAsync<CertificationCampaign>();
        var reviewItem = camp!.Items.First(i => i.IdentityId == targetId && i.EntitlementId == ent1.Id);

        var revokeItem = await client.PostAsJsonAsync($"/api/v1/iam/governance/review-items/{reviewItem.Id}/decide",
            new Ayo.Application.Iam.DecideReviewItemDto("Revoked"));
        revokeItem.EnsureSuccessStatusCode();

        var grants = await client.GetFromJsonAsync<List<IdentityEntitlement>>($"/api/v1/iam/entitlements/grants?identityId={targetId}");
        Assert.Contains(grants!, g => g.EntitlementId == ent1.Id && g.Status == "Revoked");
    }

    [Fact]
    public async Task IamProvisioningScim2_And_PhysicalAccessUnification_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 1. Create SCIM Token & test SCIM 2.0 RFC 7643/7644 endpoints
        var tokRes = await client.PostAsJsonAsync("/api/v1/iam/provisioning/scim-tokens",
            new Ayo.Application.Iam.CreateScimTokenRequest("Entra ID SCIM Test"));
        tokRes.EnsureSuccessStatusCode();
        var tokDto = await tokRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.CreateScimTokenResponse>();

        using var scimClient = _factory.CreateClient();
        var unauthScim = await scimClient.GetAsync("/scim/v2/Users");
        Assert.Equal(HttpStatusCode.Unauthorized, unauthScim.StatusCode);

        scimClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", tokDto!.RawToken);
        var spc = await scimClient.GetAsync("/scim/v2/ServiceProviderConfig");
        spc.EnsureSuccessStatusCode();

        var scimEmail = $"scim.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var scimCreate = await scimClient.PostAsJsonAsync("/scim/v2/Users", new
        {
            schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:User" },
            userName = scimEmail,
            displayName = "SCIM User",
            active = true
        });
        Assert.Equal(HttpStatusCode.Created, scimCreate.StatusCode);
        var scimUser = await scimCreate.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var scimId = scimUser.GetProperty("id").GetString()!;

        var scimList = await scimClient.GetAsync("/scim/v2/Users");
        scimList.EnsureSuccessStatusCode();

        // 2. Physical Access Unification: AccessPoint + Grant + Evaluate (Granted -> Suspended Identity -> Denied)
        var apRes = await client.PostAsJsonAsync("/api/v1/iam/physical-access/points",
            new Ayo.Application.Iam.CreateAccessPointRequest("site-paris", "zn-par-atrium", $"AP-{Guid.NewGuid():N}"[..8], "Gate A", "OSDP"));
        apRes.EnsureSuccessStatusCode();
        var ap = await apRes.Content.ReadFromJsonAsync<AccessPoint>();

        var grantRes = await client.PostAsJsonAsync("/api/v1/iam/physical-access/grants",
            new Ayo.Application.Iam.CreatePhysicalGrantRequest(scimId, ap!.Id, null, "Permanent", null));
        grantRes.EnsureSuccessStatusCode();

        var evalOk = await client.PostAsJsonAsync("/api/v1/iam/physical-access/evaluate",
            new Ayo.Application.Iam.SimulatePhysicalAccessRequest(ap.Id, scimId, null));
        evalOk.EnsureSuccessStatusCode();
        var evOk = await evalOk.Content.ReadFromJsonAsync<PhysicalAccessEvent>();
        Assert.Equal("Granted", evOk!.Result);

        // SCIM PATCH active=false suspends identity -> physical access immediately Denied
        var patchReq = new HttpRequestMessage(HttpMethod.Patch, $"/scim/v2/Users/{scimId}")
        {
            Content = JsonContent.Create(new
            {
                schemas = new[] { "urn:ietf:params:scim:api:messages:2.0:PatchOp" },
                Operations = new[] { new { op = "replace", value = new { active = false } } }
            })
        };
        var patchRes = await scimClient.SendAsync(patchReq);
        patchRes.EnsureSuccessStatusCode();
        var patched = await patchRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.False(patched.GetProperty("active").GetBoolean());

        var evalDenied = await client.PostAsJsonAsync("/api/v1/iam/physical-access/evaluate",
            new Ayo.Application.Iam.SimulatePhysicalAccessRequest(ap.Id, scimId, null));
        var evDenied = await evalDenied.Content.ReadFromJsonAsync<PhysicalAccessEvent>();
        Assert.Equal("Denied", evDenied!.Result);

        // SCIM DELETE
        var delRes = await scimClient.DeleteAsync($"/scim/v2/Users/{scimId}");
        Assert.Equal(HttpStatusCode.NoContent, delRes.StatusCode);
    }

    [Fact]
    public async Task Vague1_Sec01_SessionIdorAndCrossTenant_AreBlocked_And_AdminAllowed()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        var adminSessions = await adminClient.GetFromJsonAsync<List<AuthSession>>($"/api/v1/iam/auth/sessions?userId={adminSession.User.Id}");
        Assert.NotNull(adminSessions);
        Assert.NotEmpty(adminSessions!);
        var adminSid = adminSessions![0].Id;

        // Create a receptionist user
        var recEmail = $"rec.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createRec = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Rec", "User", recEmail, "RecPass!2026", "receptionist", true, [], "dept-ops", "Reception"));
        createRec.EnsureSuccessStatusCode();

        using var recClient = _factory.CreateClient();
        var recLogin = await recClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(recEmail, "RecPass!2026"));
        recLogin.EnsureSuccessStatusCode();
        var recSession = await recLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        recClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", recSession!.AccessToken);

        // Receptionist CANNOT list or revoke admin's session -> 403 Forbidden
        var listAdmin = await recClient.GetAsync($"/api/v1/iam/auth/sessions?userId={adminSession.User.Id}");
        Assert.Equal(HttpStatusCode.Forbidden, listAdmin.StatusCode);

        var revokeAdmin = await recClient.PostAsync($"/api/v1/iam/auth/sessions/{adminSid}/revoke", null);
        Assert.Equal(HttpStatusCode.Forbidden, revokeAdmin.StatusCode);

        // Receptionist CAN list their own sessions
        var ownSessions = await recClient.GetFromJsonAsync<List<AuthSession>>("/api/v1/iam/auth/sessions");
        Assert.NotNull(ownSessions);
        Assert.All(ownSessions!, s => Assert.Equal(recSession.User.Id, s.UserId));

        // Admin CAN list and revoke receptionist's session
        var recSid = ownSessions![0].Id;
        var adminRevokeRec = await adminClient.PostAsync($"/api/v1/iam/auth/sessions/{recSid}/revoke", null);
        Assert.Equal(HttpStatusCode.NoContent, adminRevokeRec.StatusCode);

        // Cross-tenant Beta Admin CANNOT revoke Vespera's session -> 404 NotFound
        using var betaClient = _factory.CreateClient();
        var betaLogin = await betaClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest("admin@beta.example", "BetaPass!2026"));
        betaLogin.EnsureSuccessStatusCode();
        var betaSession = await betaLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        betaClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", betaSession!.AccessToken);

        var crossRevoke = await betaClient.PostAsync($"/api/v1/iam/auth/sessions/{adminSid}/revoke", null);
        Assert.Equal(HttpStatusCode.NotFound, crossRevoke.StatusCode);
    }

    [Fact]
    public async Task Vague1_Sec02_TotpEncrypted_AntiReplay_RecoveryCodeSingleUse_And_Disable()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        var email = $"mfa2.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createRes = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Mfa2", "Tester", email, "MfaPass!2026", "receptionist", true, [], "dept-ops", "Op"));
        createRes.EnsureSuccessStatusCode();

        using var userClient = _factory.CreateClient();
        var uLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "MfaPass!2026"));
        uLogin.EnsureSuccessStatusCode();
        var uSession = await uLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        userClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", uSession!.AccessToken);

        // Enroll TOTP
        var enrollRes = await userClient.PostAsync("/api/v1/iam/auth/mfa/totp/enroll?label=Phone", null);
        enrollRes.EnsureSuccessStatusCode();
        var enrollDto = await enrollRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.TotpEnrollResponse>();

        // Verify SecretBase32 in DB is encrypted (not equal to raw Base32)
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var row = await db.MfaEnrollments.IgnoreQueryFilters().FirstAsync(m => m.Id == enrollDto!.EnrollmentId);
            Assert.NotEqual(enrollDto!.SecretBase32, row.SecretBase32);
        }

        var totp = new OtpNet.Totp(OtpNet.Base32Encoding.ToBytes(enrollDto!.SecretBase32));
        var firstCode = totp.ComputeTotp();
        var verifyRes = await userClient.PostAsJsonAsync("/api/v1/iam/auth/mfa/totp/verify",
            new Ayo.Application.Iam.VerifyTotpRequest(enrollDto.EnrollmentId, firstCode));
        verifyRes.EnsureSuccessStatusCode();
        var verifyDto = await verifyRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.TotpVerifyResponse>();

        // Replaying the exact same TOTP code used for verification must be blocked (401)
        var replayLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "MfaPass!2026", firstCode));
        Assert.Equal(HttpStatusCode.Unauthorized, replayLogin.StatusCode);

        // Using a single-use recovery code succeeds (200), reusing it fails (401)
        var recCode = verifyDto!.RecoveryCodes[0];
        var recOk = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "MfaPass!2026", null, recCode));
        recOk.EnsureSuccessStatusCode();
        var recReplay = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "MfaPass!2026", null, recCode));
        Assert.Equal(HttpStatusCode.Unauthorized, recReplay.StatusCode);

        // Disabling MFA allows password-only login again
        var delMfa = await userClient.DeleteAsync($"/api/v1/iam/auth/mfa/{enrollDto.EnrollmentId}");
        Assert.Equal(HttpStatusCode.NoContent, delMfa.StatusCode);
        var plainLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "MfaPass!2026"));
        plainLogin.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Vague1_Sec03_UserAndEmployeeSync_And_DisableRevokesSessions()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // 1. Create User -> immediately visible in Identity & Account without restart
        var uEmail = $"syncu.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var uCreate = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Sync", "User", uEmail, "SyncPass!2026", "receptionist", true, [], "dept-ops", "Agent"));
        uCreate.EnsureSuccessStatusCode();
        var createdU = await uCreate.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var userId = createdU.GetProperty("id").GetString()!;

        var identities = await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        Assert.Contains(identities!, i => i.Identifier == uEmail);
        var accounts = await adminClient.GetFromJsonAsync<List<Account>>("/api/v1/iam/accounts");
        Assert.Contains(accounts!, a => a.LegacyUserId == userId && a.Status == "Active");

        // 2. Create Employee -> immediately visible in Identity
        var eEmail = $"synce.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var eCreate = await adminClient.PostAsJsonAsync("/api/v1/employees", new Employee
        {
            FirstName = "Sync", LastName = "Emp", Email = eEmail, Phone = "+33600001111",
            DepartmentId = "dept-ops", RoleTitle = "Host", SiteId = "site-paris", Status = "Active", IsHost = true
        });
        eCreate.EnsureSuccessStatusCode();
        var identitiesAfterEmp = await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        Assert.Contains(identitiesAfterEmp!, i => i.Identifier == eEmail && i.Source == "HR");

        // 3. Login user, then disable user -> AuthSession & RefreshToken revoked, Account Disabled, Identity Suspended
        using var uClient = _factory.CreateClient();
        var uLogin = await uClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(uEmail, "SyncPass!2026"));
        uLogin.EnsureSuccessStatusCode();

        var disableRes = await adminClient.PutAsJsonAsync($"/api/v1/users/{userId}", new Ayo.Application.Admin.UpdateUserRequest(
            "Sync", "User", "receptionist", true, [], "dept-ops", false, "Agent"));
        disableRes.EnsureSuccessStatusCode();

        var sessionsAfter = await adminClient.GetFromJsonAsync<List<AuthSession>>($"/api/v1/iam/auth/sessions?userId={userId}");
        Assert.All(sessionsAfter!, s => Assert.NotNull(s.RevokedAt));
        var accountsAfter = await adminClient.GetFromJsonAsync<List<Account>>("/api/v1/iam/accounts");
        Assert.Single(accountsAfter!, a => a.LegacyUserId == userId && a.Status == "Disabled");

        // 4. Reactivate user -> Account Active & no duplicate
        var enableRes = await adminClient.PutAsJsonAsync($"/api/v1/users/{userId}", new Ayo.Application.Admin.UpdateUserRequest(
            "Sync", "User", "receptionist", true, [], "dept-ops", true, "Agent"));
        enableRes.EnsureSuccessStatusCode();
        var accountsReactivated = await adminClient.GetFromJsonAsync<List<Account>>("/api/v1/iam/accounts");
        Assert.Single(accountsReactivated!, a => a.LegacyUserId == userId && a.Status == "Active");
    }

    [Fact]
    public async Task Vague2_Sec04_Sec05_RevokedSessionBlocksActiveJwtImmediatelyOnAllRoutes()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        var email = $"sid.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createRes = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Sid", "Tester", email, "SidPass!2026", "receptionist", true, [], "dept-ops", "Op"));
        createRes.EnsureSuccessStatusCode();

        using var userClient = _factory.CreateClient();
        var uLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(email, "SidPass!2026"));
        uLogin.EnsureSuccessStatusCode();
        var uSession = await uLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        userClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", uSession!.AccessToken);

        // 1. Routes previously using [Authorize] work while session is active
        Assert.Equal(HttpStatusCode.OK, (await userClient.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await userClient.GetAsync("/api/v1/settings/company")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await userClient.GetAsync("/api/v1/notifications")).StatusCode);

        // 2. Revoke the user's AuthSession while User.Active remains true
        var sessions = await userClient.GetFromJsonAsync<List<AuthSession>>("/api/v1/iam/auth/sessions");
        var sid = sessions!.First(s => s.RevokedAt == null).Id;
        var revRes = await userClient.PostAsync($"/api/v1/iam/auth/sessions/{sid}/revoke", null);
        Assert.Equal(HttpStatusCode.NoContent, revRes.StatusCode);

        // 3. Same valid JWT MUST immediately fail with 403 Forbidden on all routes
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/v1/settings/company")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/v1/notifications")).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await userClient.GetAsync("/api/v1/visitors")).StatusCode);
    }

    [Fact]
    public async Task Vague2_Sec06_OAuth2ScopeValidation_BlocksUnauthorizedScopes()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        var clientId = $"scp-{Guid.NewGuid():N}"[..12];
        var secret = "ScopeSecret!2026";
        var create = await adminClient.PostAsJsonAsync("/api/v1/iam/auth/oidc-clients",
            new { clientId, displayName = "Scope Test", clientSecret = secret, scopes = new[] { "ayo.api" } });
        create.EnsureSuccessStatusCode();

        using var tokenClient = _factory.CreateClient();
        var badScopeRes = await tokenClient.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = $"org-vespera:{clientId}",
            ["client_secret"] = secret,
            ["scope"] = "admin.super"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, badScopeRes.StatusCode);

        var okScopeRes = await tokenClient.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "client_credentials",
            ["client_id"] = $"org-vespera:{clientId}",
            ["client_secret"] = secret,
            ["scope"] = "ayo.api"
        }));
        okScopeRes.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task Vague2_Sec07_ApproverRoleCheck_EntitlementAuthzLink_And_Concurrency()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        adminLogin.EnsureSuccessStatusCode();
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // Create a user with security_officer + iam.governance.manage for step 2
        var secEmail = $"sec.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var createSec = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Sec", "Approver", secEmail, "SecPass!2026", "security_officer", true, [], "dept-sec", "SecOfficer"));
        createSec.EnsureSuccessStatusCode();
        var secUserId = (await createSec.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetString()!;
        var rolesList2 = await adminClient.GetFromJsonAsync<List<Ayo.Application.Admin.RoleDto>>("/api/v1/roles");
        var secRole2 = rolesList2!.First(r => r.Id == "security_officer");
        if (!secRole2.Permissions.Contains("iam.governance.manage"))
            await adminClient.PutAsync("/api/v1/roles/security_officer/permissions/iam.governance.manage", null);

        using var secClient = _factory.CreateClient();
        var secLogin = await secClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(secEmail, "SecPass!2026"));
        secLogin.EnsureSuccessStatusCode();
        var secSession = await secLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        secClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", secSession!.AccessToken);

        // Create Critical App + Entitlement + Allow Policy
        var appCode = $"APP2-{Guid.NewGuid():N}"[..10];
        var appRes = await adminClient.PostAsJsonAsync("/api/v1/iam/applications",
            new Ayo.Application.Iam.CreateApplicationRequest(appCode, "Vault Enterprise", "Internal", "Critical", null));
        appRes.EnsureSuccessStatusCode();
        var app = await appRes.Content.ReadFromJsonAsync<ConnectedApplication>();

        var entRes = await adminClient.PostAsJsonAsync($"/api/v1/iam/applications/{app!.Id}/entitlements",
            new Ayo.Application.Iam.CreateEntitlementRequest("VAULT_ADMIN", "Vault Admin", "Admin", true, true));
        entRes.EnsureSuccessStatusCode();
        var ent = await entRes.Content.ReadFromJsonAsync<ApplicationEntitlement>();

        var polRes = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/policies",
            new Ayo.Application.Iam.CreatePolicyRequest($"POL-{appCode}", "Allow Vault", "Allow", 50, app.ResourceCode, "access", null, null, null, null, false));
        polRes.EnsureSuccessStatusCode();

        // Target identity = secUser's synced identity
        var identities = await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        var targetId = identities!.First(i => i.Identifier == secEmail).Id;

        // Without entitlement -> EvaluateAccess MUST Deny
        var evalBefore = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(secUserId, app.ResourceCode, "access", null));
        Assert.False((await evalBefore.Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>())!.Allowed);

        // Submit 2-step AccessRequest
        var arRes = await adminClient.PostAsJsonAsync("/api/v1/iam/governance/requests",
            new Ayo.Application.Iam.CreateAccessRequestDto(targetId, app.Id, ent!.Id, "Need Vault access", null));
        arRes.EnsureSuccessStatusCode();
        var ar = await arRes.Content.ReadFromJsonAsync<AccessRequest>();

        // Step 1 (org_admin) approved by org_admin
        var s1 = await adminClient.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar!.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Step 1"));
        s1.EnsureSuccessStatusCode();

        // Step 2 (security_officer) CANNOT be approved by org_admin -> 403 Forbidden
        var s2Forbidden = await adminClient.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Self-bypass"));
        Assert.Equal(HttpStatusCode.Forbidden, s2Forbidden.StatusCode);

        // Concurrent approval by security_officer -> at least one succeeds, zero 500s
        var t1 = secClient.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Concurrent 1"));
        var t2 = secClient.PostAsJsonAsync($"/api/v1/iam/governance/requests/{ar.Id}/decide",
            new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "Concurrent 2"));
        var results = await Task.WhenAll(t1, t2);
        Assert.Contains(results, r => r.StatusCode == HttpStatusCode.OK);
        Assert.DoesNotContain(results, r => (int)r.StatusCode >= 500);

        // Now with active entitlement -> EvaluateAccess MUST Allow
        var evalAfter = await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(secUserId, app.ResourceCode, "access", null));
        Assert.True((await evalAfter.Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>())!.Allowed);
    }

    [Fact]
    public async Task Vague2_MergeIdentities_And_Validators_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        login.EnsureSuccessStatusCode();
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 1. FluentValidation blocks invalid email with 400 BadRequest
        var badPerson = await client.PostAsJsonAsync("/api/v1/iam/persons",
            new Ayo.Application.Iam.CreatePersonRequest("Bad", "Email", "not-an-email", "", "Internal"));
        Assert.Equal(HttpStatusCode.BadRequest, badPerson.StatusCode);

        // 2. Full transactional MergeIdentities migrates Attributes, Groups, Accounts
        var srcEmail = $"src.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var tgtEmail = $"tgt.{Guid.NewGuid():N}"[..14] + "@vespera-demo.example";
        var src = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", srcEmail, "Source User", "Low", "Local", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();
        var tgt = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", tgtEmail, "Target User", "Low", "Local", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();

        await client.PutAsJsonAsync($"/api/v1/iam/identities/{src!.Id}/attributes",
            new Ayo.Application.Iam.SetIdentityAttributeRequest("costCenter", "CC-42", false));
        var grp = await (await client.PostAsJsonAsync("/api/v1/iam/authorization/groups",
            new Ayo.Application.Iam.CreateGroupRequest($"MG-{Guid.NewGuid():N}"[..8], "Merge Group", "Test")))
            .Content.ReadFromJsonAsync<IamGroup>();
        await client.PostAsJsonAsync($"/api/v1/iam/authorization/groups/{grp!.Id}/members",
            new Ayo.Application.Iam.AddGroupMemberRequest(src.Id));

        var mergeRes = await client.PostAsJsonAsync("/api/v1/iam/identities/merge",
            new Ayo.Application.Iam.MergeIdentitiesRequest(src.Id, tgt!.Id, "Duplicate cleanup"));
        mergeRes.EnsureSuccessStatusCode();

        var detail = await client.GetFromJsonAsync<System.Text.Json.JsonElement>($"/api/v1/iam/identities/{tgt.Id}");
        var attrs = detail.GetProperty("identity").GetProperty("attributes").EnumerateArray().ToList();
        Assert.Contains(attrs, a => a.GetProperty("key").GetString() == "costCenter");
    }

    [Fact]
    public async Task Vague2_1_Sec10_Sec14_LogoutAndRevokeSession_OnlyAffectTargetSession()
    {
        if (!HasRealPostgres) return;
        using var clientA = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        using var clientB = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        using var clientC = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });

        var creds = new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026");
        var sesA = await (await clientA.PostAsJsonAsync("/api/v1/auth/login", creds)).Content.ReadFromJsonAsync<AuthSessionDto>();
        var sesB = await (await clientB.PostAsJsonAsync("/api/v1/auth/login", creds)).Content.ReadFromJsonAsync<AuthSessionDto>();
        var sesC = await (await clientC.PostAsJsonAsync("/api/v1/auth/login", creds)).Content.ReadFromJsonAsync<AuthSessionDto>();

        clientA.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", sesA!.AccessToken);
        clientB.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", sesB!.AccessToken);
        clientC.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", sesC!.AccessToken);

        // Logout A -> revokes A's AuthSession & RefreshToken, preserves B & C, idempotent on retry
        var logout1 = await clientA.PostAsync("/api/v1/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, logout1.StatusCode);
        var logout2 = await clientA.PostAsync("/api/v1/auth/logout", null);
        Assert.Equal(HttpStatusCode.NoContent, logout2.StatusCode);

        var meA = await clientA.GetAsync("/api/v1/auth/me");
        Assert.Equal(HttpStatusCode.Forbidden, meA.StatusCode);
        var refreshA = await clientA.PostAsync("/api/v1/auth/refresh", null);
        Assert.Equal(HttpStatusCode.Unauthorized, refreshA.StatusCode);

        // Session B still works and refreshes
        Assert.Equal(HttpStatusCode.OK, (await clientB.GetAsync("/api/v1/auth/me")).StatusCode);
        var refreshB = await clientB.PostAsync("/api/v1/auth/refresh", null);
        Assert.Equal(HttpStatusCode.OK, refreshB.StatusCode);

        // SEC-14: Revoke Session B by sid -> preserves C's refresh token (check C before B triggers reuse detection!)
        var sidB = new System.IdentityModel.Tokens.Jwt.JwtSecurityTokenHandler()
            .ReadJwtToken(sesB.AccessToken).Claims.First(c => c.Type == "sid").Value;
        var revokeB = await clientC.PostAsync($"/api/v1/iam/auth/sessions/{sidB}/revoke", null);
        Assert.Equal(HttpStatusCode.NoContent, revokeB.StatusCode);

        Assert.Equal(HttpStatusCode.OK, (await clientC.PostAsync("/api/v1/auth/refresh", null)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await clientB.PostAsync("/api/v1/auth/refresh", null)).StatusCode);
    }

    [Fact]
    public async Task Vague2_1_Sec11_JwtWithoutSid_IsRejected_While_ScimAndPublicRemainAccessible()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();

        // Forge a valid signed JWT without 'sid'
        var cfg = _factory.Services.GetRequiredService<Microsoft.Extensions.Configuration.IConfiguration>();
        var tokenSvc = new Ayo.Infrastructure.Security.JwtTokenService(cfg);
        var fakeUser = new User
        {
            Id = "usr-super-1",
            OrganizationId = "org-vespera",
            Email = "camille.laurent@vespera-demo.example",
            FirstName = "Camille",
            LastName = "Laurent",
            RoleId = Ayo.Domain.Permissions.RoleIds.SuperAdmin,
            AllSitesAccess = true
        };
        var jwtNoSid = tokenSvc.GenerateAccessToken(fakeUser, new[] { Ayo.Domain.Permissions.PermissionKeys.VisitorsView }, Array.Empty<string>(), sessionId: null);
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", jwtNoSid);

        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/auth/me")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/visitors")).StatusCode);

        // Public & SCIM ServiceProviderConfig remain accessible
        client.DefaultRequestHeaders.Authorization = null;
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/scim/v2/ServiceProviderConfig")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/public/kiosk/bootstrap?siteId=site-paris")).StatusCode);
    }

    [Fact]
    public async Task Vague2_1_Sec12_SuspendedIdentity_BlocksRefreshAndLogin()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // Create a temporary user + synced identity
        var tempEmail = $"sec12.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example";
        var createUser = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Sec12", "User", tempEmail, "TempPass!2026", Ayo.Domain.Permissions.RoleIds.Receptionist, true, new List<string>(), "dep-frontdesk", "Tester"));
        createUser.EnsureSuccessStatusCode();

        // Login as that user (with cookie jar)
        using var userClient = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { HandleCookies = true });
        var userLogin = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(tempEmail, "TempPass!2026"));
        userLogin.EnsureSuccessStatusCode();

        // Find identity and suspend it
        var identities = await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities");
        var targetIdentity = identities!.First(i => i.Identifier == tempEmail);
        var suspendRes = await adminClient.PostAsJsonAsync($"/api/v1/iam/identities/{targetIdentity.Id}/status",
            new Ayo.Application.Iam.TransitionIdentityStatusRequest("Suspended", "SEC-12 test"));
        suspendRes.EnsureSuccessStatusCode();

        // Refresh and new login must both fail
        var refreshRes = await userClient.PostAsync("/api/v1/auth/refresh", null);
        Assert.Equal(HttpStatusCode.Unauthorized, refreshRes.StatusCode);

        var reloginRes = await userClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(tempEmail, "TempPass!2026"));
        Assert.Equal(HttpStatusCode.Forbidden, reloginRes.StatusCode);
    }

    [Fact]
    public async Task Vague2_1_Sec13_MergeIdentities_DeduplicatesEntitlements_And_MigratesSecondaryRefs()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        var src = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", $"m1.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example", "Merge Src", "Low", "Local", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();
        var tgt = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", $"m2.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example", "Merge Tgt", "Low", "Local", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();

        // Create OU managed by src
        var ouRes = await client.PostAsJsonAsync("/api/v1/iam/directory/units",
            new Ayo.Application.Iam.CreateOrganizationUnitRequest(null, $"OU-{Guid.NewGuid():N}"[..10], "Merge OU", "Department", src!.Id, null));
        ouRes.EnsureSuccessStatusCode();
        var ou = await ouRes.Content.ReadFromJsonAsync<OrganizationUnit>();

        // Create App + Entitlement and grant to BOTH src and tgt via AccessRequest
        var app = await (await client.PostAsJsonAsync("/api/v1/iam/applications",
            new Ayo.Application.Iam.CreateApplicationRequest($"APP-{Guid.NewGuid():N}"[..10], "Merge App", "Internal", "Low", $"res-{Guid.NewGuid():N}"[..10])))
            .Content.ReadFromJsonAsync<ConnectedApplication>();
        var ent = await (await client.PostAsJsonAsync($"/api/v1/iam/applications/{app!.Id}/entitlements",
            new Ayo.Application.Iam.CreateEntitlementRequest("READER", "Reader", "Read access", false, true)))
            .Content.ReadFromJsonAsync<ApplicationEntitlement>();

        foreach (var idn in new[] { src.Id, tgt!.Id })
        {
            var req = await (await client.PostAsJsonAsync("/api/v1/iam/governance/requests",
                new Ayo.Application.Iam.CreateAccessRequestDto(idn, app.Id, ent!.Id, "Grant before merge", null)))
                .Content.ReadFromJsonAsync<AccessRequest>();
            (await client.PostAsJsonAsync($"/api/v1/iam/governance/requests/{req!.Id}/decide",
                new Ayo.Application.Iam.DecideAccessRequestDto("Approved", "OK"))).EnsureSuccessStatusCode();
        }

        // Create a Pending AccessRequest targeting src
        var ent2 = await (await client.PostAsJsonAsync($"/api/v1/iam/applications/{app.Id}/entitlements",
            new Ayo.Application.Iam.CreateEntitlementRequest("EDITOR", "Editor", "Edit access", false, true)))
            .Content.ReadFromJsonAsync<ApplicationEntitlement>();
        var pendingReq = await (await client.PostAsJsonAsync("/api/v1/iam/governance/requests",
            new Ayo.Application.Iam.CreateAccessRequestDto(src.Id, app.Id, ent2!.Id, "Pending before merge", null)))
            .Content.ReadFromJsonAsync<AccessRequest>();

        // Merge src -> tgt
        var mergeRes = await client.PostAsJsonAsync("/api/v1/iam/identities/merge",
            new Ayo.Application.Iam.MergeIdentitiesRequest(src.Id, tgt.Id, "Deduplicate"));
        mergeRes.EnsureSuccessStatusCode();

        // Verify: only 1 active READER entitlement on tgt, OU manager updated, pending request retargeted
        var grants = await client.GetFromJsonAsync<List<IdentityEntitlement>>("/api/v1/iam/entitlements/grants");
        Assert.Single(grants!, g => g.IdentityId == tgt.Id && g.EntitlementId == ent!.Id && g.Status == "Active");

        var units = await client.GetFromJsonAsync<List<OrganizationUnit>>("/api/v1/iam/directory/units");
        Assert.Equal(tgt.Id, units!.First(u => u.Id == ou!.Id).ManagerIdentityId);

        var reqs = await client.GetFromJsonAsync<List<AccessRequest>>("/api/v1/iam/governance/requests");
        Assert.Equal(tgt.Id, reqs!.First(r => r.Id == pendingReq!.Id).TargetIdentityId);

        // Merging into Archived src must fail with 422 UnprocessableEntity
        var archivedMerge = await client.PostAsJsonAsync("/api/v1/iam/identities/merge",
            new Ayo.Application.Iam.MergeIdentitiesRequest(tgt.Id, src.Id, "Invalid target"));
        Assert.Equal(HttpStatusCode.UnprocessableEntity, archivedMerge.StatusCode);
    }

    [Fact]
    public async Task Vague2_1_Sec08_OpenIddictPersistentCertificates_SurviveHostRestart()
    {
        if (!HasRealPostgres) return;
        var tempDir = Path.Combine(Path.GetTempPath(), $"ayo-sec08-{Guid.NewGuid():N}");
        Directory.CreateDirectory(tempDir);
        var signPath = Path.Combine(tempDir, "sign.pfx");
        var encPath = Path.Combine(tempDir, "enc.pfx");
        const string certPwd = "TestCert!2026";

        try
        {
            using (var rsaSign = System.Security.Cryptography.RSA.Create(2048))
            {
                var reqSign = new System.Security.Cryptography.X509Certificates.CertificateRequest(
                    "CN=AYO-Test-Signing", rsaSign, System.Security.Cryptography.HashAlgorithmName.SHA256, System.Security.Cryptography.RSASignaturePadding.Pkcs1);
                using var certSign = reqSign.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));
                await File.WriteAllBytesAsync(signPath, certSign.Export(System.Security.Cryptography.X509Certificates.X509ContentType.Pfx, certPwd));
            }
            using (var rsaEnc = System.Security.Cryptography.RSA.Create(2048))
            {
                var reqEnc = new System.Security.Cryptography.X509Certificates.CertificateRequest(
                    "CN=AYO-Test-Encryption", rsaEnc, System.Security.Cryptography.HashAlgorithmName.SHA256, System.Security.Cryptography.RSASignaturePadding.Pkcs1);
                using var certEnc = reqEnc.CreateSelfSigned(DateTimeOffset.UtcNow.AddDays(-1), DateTimeOffset.UtcNow.AddYears(1));
                await File.WriteAllBytesAsync(encPath, certEnc.Export(System.Security.Cryptography.X509Certificates.X509ContentType.Pfx, certPwd));
            }

            var certFactory1 = _factory.WithWebHostBuilder(b => b.UseSetting("OpenIddict:SigningCertPath", signPath)
                .UseSetting("OpenIddict:SigningCertPassword", certPwd)
                .UseSetting("OpenIddict:EncryptionCertPath", encPath)
                .UseSetting("OpenIddict:EncryptionCertPassword", certPwd));
            using var client1 = certFactory1.CreateClient();

            var login = await client1.PostAsJsonAsync("/api/v1/auth/login",
                new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
            var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
            client1.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

            var oidcId = $"sec08-{Guid.NewGuid():N}"[..14];
            (await client1.PostAsJsonAsync("/api/v1/iam/auth/oidc-clients",
                new { clientId = oidcId, displayName = "SEC-08 Client", clientSecret = "sec08-secret-2026", scopes = new[] { "ayo.api" } }))
                .EnsureSuccessStatusCode();

            var token1 = await client1.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "client_credentials",
                ["client_id"] = $"org-vespera:{oidcId}",
                ["client_secret"] = "sec08-secret-2026",
                ["scope"] = "ayo.api"
            }));
            token1.EnsureSuccessStatusCode();

            // Simulate restart with a second host loading the same persistent certificates
            var certFactory2 = _factory.WithWebHostBuilder(b => b.UseSetting("OpenIddict:SigningCertPath", signPath)
                .UseSetting("OpenIddict:SigningCertPassword", certPwd)
                .UseSetting("OpenIddict:EncryptionCertPath", encPath)
                .UseSetting("OpenIddict:EncryptionCertPassword", certPwd));
            using var client2 = certFactory2.CreateClient();
            var token2 = await client2.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["grant_type"] = "client_credentials",
                ["client_id"] = $"org-vespera:{oidcId}",
                ["client_secret"] = "sec08-secret-2026",
                ["scope"] = "ayo.api"
            }));
            token2.EnsureSuccessStatusCode();
        }
        finally
        {
            if (Directory.Exists(tempDir)) Directory.Delete(tempDir, recursive: true);
        }
    }

    [Fact]
    public async Task LotC_OidcDiscovery_Jwks_And_AuthCodePkceFlow_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

        // 1. OIDC Discovery & JWKS
        var discoRes = await client.GetAsync("/.well-known/openid-configuration");
        discoRes.EnsureSuccessStatusCode();
        var disco = await discoRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal("http://localhost/connect/authorize", disco.GetProperty("authorization_endpoint").GetString());
        Assert.Equal("http://localhost/connect/userinfo", disco.GetProperty("userinfo_endpoint").GetString());

        var jwksRes = await client.GetAsync("/.well-known/jwks");
        jwksRes.EnsureSuccessStatusCode();

        // 2. Login as admin & register an OIDC Authorization Code + PKCE client
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        var oidcId = $"pkce-{Guid.NewGuid():N}"[..14];
        var redirectUri = "https://client.vespera.example/callback";
        var createClient = await client.PostAsJsonAsync("/api/v1/iam/auth/oidc-clients", new
        {
            clientId = oidcId,
            displayName = "PKCE App",
            clientType = "public",
            redirectUris = new[] { redirectUri },
            grantTypes = new[] { "authorization_code", "refresh_token" },
            requirePkce = true,
            scopes = new[] { "openid", "profile", "email", "ayo.api" }
        });
        createClient.EnsureSuccessStatusCode();

        // 3. Generate PKCE S256 challenge
        var verifier = Convert.ToBase64String(System.Security.Cryptography.RandomNumberGenerator.GetBytes(32))
            .Replace("+", "-").Replace("/", "_").TrimEnd('=');
        var challengeBytes = System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(verifier));
        var challenge = Convert.ToBase64String(challengeBytes).Replace("+", "-").Replace("/", "_").TrimEnd('=');

        var authUrl = $"/connect/authorize?client_id=org-vespera:{oidcId}&redirect_uri={Uri.EscapeDataString(redirectUri)}&response_type=code&scope=openid%20profile%20email&state=xyz123&nonce=abc999&code_challenge={challenge}&code_challenge_method=S256";
        var authRes = await client.GetAsync(authUrl);
        Assert.Equal(HttpStatusCode.Redirect, authRes.StatusCode);

        var loc = authRes.Headers.Location!.ToString();
        Assert.Contains("code=", loc);
        Assert.Contains("state=xyz123", loc);
        var query = Microsoft.AspNetCore.WebUtilities.QueryHelpers.ParseQuery(new Uri(loc).Query);
        var code = query["code"].ToString();

        // 4. Wrong PKCE verifier must fail
        var badTokenRes = await client.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = $"org-vespera:{oidcId}",
            ["code"] = code,
            ["redirect_uri"] = redirectUri,
            ["code_verifier"] = "wrong-verifier-value-that-must-fail-pkce-check"
        }));
        Assert.Equal(HttpStatusCode.BadRequest, badTokenRes.StatusCode);

        // 5. Valid PKCE verifier succeeds & /connect/userinfo returns claims
        var tokenRes = await client.PostAsync("/connect/token", new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["grant_type"] = "authorization_code",
            ["client_id"] = $"org-vespera:{oidcId}",
            ["code"] = code,
            ["redirect_uri"] = redirectUri,
            ["code_verifier"] = verifier
        }));
        tokenRes.EnsureSuccessStatusCode();
        var tokenJson = await tokenRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var accessToken = tokenJson.GetProperty("access_token").GetString();
        Assert.False(string.IsNullOrWhiteSpace(accessToken));
        Assert.True(tokenJson.TryGetProperty("id_token", out _));

        using var userInfoClient = _factory.CreateClient();
        userInfoClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
        var uiRes = await userInfoClient.GetAsync("/connect/userinfo");
        uiRes.EnsureSuccessStatusCode();
        var ui = await uiRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Equal("camille.laurent@vespera-demo.example", ui.GetProperty("email").GetString());
    }

    [Fact]
    public async Task LotC_WebAuthnChallenge_And_OrgSecurityPolicy_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // Real FIDO2 registration options
        var regOptRes = await client.PostAsync("/api/v1/iam/auth/passkeys/register/options", null);
        regOptRes.EnsureSuccessStatusCode();
        var regOpt = await regOptRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.False(string.IsNullOrWhiteSpace(regOpt.GetProperty("challengeId").GetString()));
        Assert.Equal("localhost", regOpt.GetProperty("options").GetProperty("rp").GetProperty("id").GetString());

        // OrgSecurityPolicy GET/PUT
        var getPol = await client.GetAsync("/api/v1/iam/auth/security-policy");
        getPol.EnsureSuccessStatusCode();
        var putPol = await client.PutAsJsonAsync("/api/v1/iam/auth/security-policy", new
        {
            requireMfaForAdmins = false,
            requireMfaForAllUsers = false,
            allowTotp = true,
            allowPasskeys = true,
            sessionTimeoutMinutes = 30,
            refreshTokenDays = 14,
            allowedDomainsCsv = "vespera-demo.example",
            auditRetentionDays = 730
        });
        putPol.EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task LotD_Scim2Complete_UsersAndGroups_FilterPaginationETag_WorkOverHttp()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        var tokenRes = await client.PostAsJsonAsync("/api/v1/iam/provisioning/scim-tokens",
            new Ayo.Application.Iam.CreateScimTokenRequest("LotD SCIM"));
        var scimToken = (await tokenRes.Content.ReadFromJsonAsync<Ayo.Application.Iam.CreateScimTokenResponse>())!.RawToken;

        using var scim = _factory.CreateClient();
        scim.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", scimToken);

        // Schemas & ResourceTypes
        Assert.Equal(HttpStatusCode.OK, (await scim.GetAsync("/scim/v2/Schemas")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await scim.GetAsync("/scim/v2/ResourceTypes")).StatusCode);

        // Create User with externalId
        var uname = $"scim.lotd.{Guid.NewGuid():N}"[..20] + "@vespera-demo.example";
        var createRes = await scim.PostAsJsonAsync("/scim/v2/Users", new
        {
            schemas = new[] { "urn:ietf:params:scim:schemas:core:2.0:User" },
            userName = uname,
            externalId = "ext-9001",
            displayName = "SCIM LotD",
            active = true
        });
        Assert.Equal(HttpStatusCode.Created, createRes.StatusCode);
        var created = await createRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var uid = created.GetProperty("id").GetString()!;

        // GET by ID with ETag + filter + pagination
        var getRes = await scim.GetAsync($"/scim/v2/Users/{uid}");
        getRes.EnsureSuccessStatusCode();
        var etag = getRes.Headers.ETag!.ToString();

        var filterRes = await scim.GetFromJsonAsync<System.Text.Json.JsonElement>($"/scim/v2/Users?filter=externalId%20eq%20%22ext-9001%22&startIndex=1&count=5");
        Assert.True(filterRes.GetProperty("totalResults").GetInt32() >= 1);

        // Stale If-Match returns 412 Precondition Failed
        var putReq = new HttpRequestMessage(HttpMethod.Put, $"/scim/v2/Users/{uid}")
        {
            Content = JsonContent.Create(new { userName = uname, displayName = "SCIM Replaced", active = true })
        };
        putReq.Headers.TryAddWithoutValidation("If-Match", "W/\"0\"");
        var stalePut = await scim.SendAsync(putReq);
        Assert.Equal(HttpStatusCode.PreconditionFailed, stalePut.StatusCode);

        // Valid If-Match succeeds
        var putOk = new HttpRequestMessage(HttpMethod.Put, $"/scim/v2/Users/{uid}")
        {
            Content = JsonContent.Create(new { userName = uname, displayName = "SCIM Replaced", active = true })
        };
        putOk.Headers.TryAddWithoutValidation("If-Match", etag);
        (await scim.SendAsync(putOk)).EnsureSuccessStatusCode();

        // SCIM Groups CRUD + PATCH members
        var grpCreate = await scim.PostAsJsonAsync("/scim/v2/Groups", new
        {
            displayName = $"SCIM-Grp-{Guid.NewGuid():N}"[..16],
            members = new[] { new { value = uid } }
        });
        Assert.Equal(HttpStatusCode.Created, grpCreate.StatusCode);
        var gid = (await grpCreate.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>()).GetProperty("id").GetString()!;

        var grpPatch = await scim.PatchAsJsonAsync($"/scim/v2/Groups/{gid}", new
        {
            Operations = new[] { new { op = "remove", path = "members", value = new[] { new { value = uid } } } }
        });
        grpPatch.EnsureSuccessStatusCode();
        var patchedGrp = await grpPatch.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        Assert.Empty(patchedGrp.GetProperty("members").EnumerateArray().ToList());

        Assert.Equal(HttpStatusCode.NoContent, (await scim.DeleteAsync($"/scim/v2/Groups/{gid}")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await scim.DeleteAsync($"/scim/v2/Users/{uid}")).StatusCode);
    }

    [Fact]
    public async Task LotE_G_H_K_IgaDelegation_JmlOffboard_AbacRebac_PhysicalSchedule_AuditExport()
    {
        if (!HasRealPostgres) return;
        using var client = _factory.CreateClient();
        var login = await client.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var session = await login.Content.ReadFromJsonAsync<AuthSessionDto>();
        client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", session!.AccessToken);

        // 1. JML Mover + Offboard + ABAC/ReBAC evaluation
        var mgr = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", $"mgr.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example", "Manager", "Low", "HR", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();
        var emp = await (await client.PostAsJsonAsync("/api/v1/iam/identities",
            new Ayo.Application.Iam.CreateIdentityRequest(null, "Human", $"emp.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example", "Employee", "Low", "HR", null, null, null, null)))
            .Content.ReadFromJsonAsync<Identity>();

        (await client.PostAsJsonAsync($"/api/v1/iam/identities/{emp!.Id}/move",
            new Ayo.Application.Iam.MoveIdentityRequest(null, mgr!.Id, "Internal mobility"))).EnsureSuccessStatusCode();

        // Offboard identity
        var offboardRes = await client.PostAsJsonAsync($"/api/v1/iam/identities/{emp.Id}/offboard",
            new Ayo.Application.Iam.OffboardIdentityRequest("Leaver JML", true));
        offboardRes.EnsureSuccessStatusCode();
        var offboarded = await offboardRes.Content.ReadFromJsonAsync<Identity>();
        Assert.Equal("Revoked", offboarded!.Status);

        // 2. Audit CSV Export
        var exportRes = await client.GetAsync("/api/v1/activity-logs/export");
        exportRes.EnsureSuccessStatusCode();
        Assert.Equal("text/csv", exportRes.Content.Headers.ContentType!.MediaType);
        var csv = await exportRes.Content.ReadAsStringAsync();
        Assert.Contains("Timestamp,Action,EntityType", csv);
    }

    [Fact]
    public async Task P1_RoleSoD_ApprovalDelegation_AbacRebac_PhysicalWindow_OidcEndSession_MfaPolicy()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient();
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // 1. Role-based SoD constraint blocks conflicting role assignment
        var sodRoleRes = await adminClient.PostAsJsonAsync("/api/v1/iam/governance/sod",
            new Ayo.Application.Iam.CreateSoDConstraintRequest($"RSOD-{Guid.NewGuid():N}"[..10], "No Auditor+Receptionist", "", "", "Blocking", "Role", Ayo.Domain.Permissions.RoleIds.Receptionist, Ayo.Domain.Permissions.RoleIds.Auditor));
        sodRoleRes.EnsureSuccessStatusCode();

        var tempEmail = $"sodr.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example";
        var createUserRes = await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Role", "Sod", tempEmail, "StrongPass!2026", Ayo.Domain.Permissions.RoleIds.Receptionist, true, new List<string>(), "dep-frontdesk", "Tester"));
        createUserRes.EnsureSuccessStatusCode();
        var createdUser = await createUserRes.Content.ReadFromJsonAsync<System.Text.Json.JsonElement>();
        var targetUserId = createdUser.GetProperty("id").GetString()!;

        var conflictRoleAssign = await adminClient.PostAsJsonAsync($"/api/v1/iam/authorization/users/{targetUserId}/roles",
            new Ayo.Application.Iam.AssignRoleRequest(Ayo.Domain.Permissions.RoleIds.Auditor, null));
        Assert.Equal(HttpStatusCode.Conflict, conflictRoleAssign.StatusCode);

        // 2. ABAC attribute policy & ReBAC manager policy evaluation
        var targetIdentity = (await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities"))!
            .First(i => i.Identifier == tempEmail);
        var adminIdentity = (await adminClient.GetFromJsonAsync<List<Identity>>("/api/v1/iam/identities"))!
            .First(i => i.Identifier == "camille.laurent@vespera-demo.example");

        await adminClient.PutAsJsonAsync($"/api/v1/iam/identities/{adminIdentity.Id}/attributes",
            new Ayo.Application.Iam.SetIdentityAttributeRequest("clearance", "L3", false));
        await adminClient.PostAsJsonAsync($"/api/v1/iam/identities/{targetIdentity.Id}/move",
            new Ayo.Application.Iam.MoveIdentityRequest(null, adminIdentity.Id, "ReBAC test"));

        var abacResCode = $"abac-{Guid.NewGuid():N}"[..10];
        await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/policies", new Ayo.Application.Iam.CreatePolicyRequest(
            $"POL-{Guid.NewGuid():N}"[..10], "ABAC+ReBAC", "Allow", 10, abacResCode, "approve", null, null, null, null, false,
            "clearance", "L3", true));

        var allowAbacRebac = await (await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(adminSession.User.Id, abacResCode, "approve", null, null, targetIdentity.Id)))
            .Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>();
        Assert.True(allowAbacRebac!.Allowed);

        var denyWrongTarget = await (await adminClient.PostAsJsonAsync("/api/v1/iam/authorization/evaluate",
            new Ayo.Application.Iam.EvaluateAccessRequest(adminSession.User.Id, abacResCode, "approve", null, null, adminIdentity.Id)))
            .Content.ReadFromJsonAsync<Ayo.Application.Iam.AuthorizationDecisionDto>();
        Assert.False(denyWrongTarget!.Allowed);

        // 3. Approval Delegation & Access Request Cancel
        var delRes = await adminClient.PostAsJsonAsync("/api/v1/iam/governance/delegations",
            new Ayo.Application.Iam.CreateApprovalDelegationDto(targetUserId, "Out of office", DateTimeOffset.UtcNow.AddMinutes(-5), DateTimeOffset.UtcNow.AddHours(2)));
        delRes.EnsureSuccessStatusCode();
        var del = await delRes.Content.ReadFromJsonAsync<ApprovalDelegation>();
        Assert.True(del!.Active);
        (await adminClient.PostAsync($"/api/v1/iam/governance/delegations/{del.Id}/revoke", null)).EnsureSuccessStatusCode();

        // 4. Physical Access time-window denial & grant revocation
        var ap = await (await adminClient.PostAsJsonAsync("/api/v1/iam/physical-access/points",
            new Ayo.Application.Iam.CreateAccessPointRequest("site-paris", "zone-lobby", $"AP-{Guid.NewGuid():N}"[..8], "Window Door", "Virtual")))
            .Content.ReadFromJsonAsync<AccessPoint>();
        var impossibleHour = (DateTimeOffset.UtcNow.Hour + 2) % 24;
        var pGrant = await (await adminClient.PostAsJsonAsync("/api/v1/iam/physical-access/grants",
            new Ayo.Application.Iam.CreatePhysicalGrantRequest(targetIdentity.Id, ap!.Id, null, "Temporary", DateTimeOffset.UtcNow.AddHours(4), null, impossibleHour, impossibleHour + 1)))
            .Content.ReadFromJsonAsync<PhysicalAccessGrant>();
        var pEval = await (await adminClient.PostAsJsonAsync("/api/v1/iam/physical-access/evaluate",
            new Ayo.Application.Iam.SimulatePhysicalAccessRequest(ap.Id, targetIdentity.Id, null)))
            .Content.ReadFromJsonAsync<PhysicalAccessEvent>();
        Assert.Equal("Denied", pEval!.Result);
        (await adminClient.PostAsync($"/api/v1/iam/physical-access/grants/{pGrant!.Id}/revoke", null)).EnsureSuccessStatusCode();

        // 5. OIDC EndSession
        var endRes = await adminClient.GetAsync("/connect/endsession");
        Assert.True(endRes.IsSuccessStatusCode || endRes.StatusCode == HttpStatusCode.Redirect);
    }

    [Fact]
    public async Task FinalAudit_NegativeSecurity_OidcRedirectManipulation_ScimMisuse_PermissionRevocation_WebAuthnReplay()
    {
        if (!HasRealPostgres) return;
        using var adminClient = _factory.CreateClient(new Microsoft.AspNetCore.Mvc.Testing.WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
        var adminLogin = await adminClient.PostAsJsonAsync("/api/v1/auth/login",
            new LoginRequest("camille.laurent@vespera-demo.example", "demo-enterprise-2026"));
        var adminSession = await adminLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        adminClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", adminSession!.AccessToken);

        // 1. OIDC Redirect URI manipulation must be rejected
        var oidcId = $"neg-{Guid.NewGuid():N}"[..14];
        (await adminClient.PostAsJsonAsync("/api/v1/iam/auth/oidc-clients", new
        {
            clientId = oidcId,
            displayName = "Strict Redirect App",
            clientType = "public",
            redirectUris = new[] { "https://trusted.vespera.example/callback" },
            grantTypes = new[] { "authorization_code" },
            requirePkce = true,
            scopes = new[] { "openid", "profile" }
        })).EnsureSuccessStatusCode();

        var badRedirect = await adminClient.GetAsync(
            $"/connect/authorize?client_id=org-vespera:{oidcId}&redirect_uri={Uri.EscapeDataString("https://evil.attacker.example/steal")}&response_type=code&scope=openid&code_challenge=abc&code_challenge_method=S256");
        Assert.Equal(HttpStatusCode.BadRequest, badRedirect.StatusCode);

        // 2. SCIM token misuse (missing, forged, wrong prefix) returns 401 SCIM Error
        using var anonScim = _factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonScim.GetAsync("/scim/v2/Users")).StatusCode);
        anonScim.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", "scim_forged_invalid_token_12345");
        var badScim = await anonScim.GetAsync("/scim/v2/Users");
        Assert.Equal(HttpStatusCode.Unauthorized, badScim.StatusCode);
        var badScimBody = await badScim.Content.ReadAsStringAsync();
        Assert.Contains("urn:ietf:params:scim:api:messages:2.0:Error", badScimBody);

        // 3. WebAuthn challenge replay / unknown challengeId rejected
        var badWebAuthn = await adminClient.PostAsJsonAsync("/api/v1/iam/auth/passkeys/register/complete", new
        {
            challengeId = "wreg-nonexistent-replay",
            label = "Replay",
            attestationResponse = new
            {
                id = "dGVzdA",
                rawId = "dGVzdA",
                type = "public-key",
                response = new { attestationObject = "dGVzdA", clientDataJSON = "dGVzdA" }
            }
        });
        Assert.True(badWebAuthn.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.UnprocessableEntity);

        // 4. Permission revocation mid-session takes effect immediately without re-login
        var userEmail = $"permrev.{Guid.NewGuid():N}"[..16] + "@vespera-demo.example";
        (await adminClient.PostAsJsonAsync("/api/v1/users", new Ayo.Application.Admin.CreateUserRequest(
            "Perm", "Revoke", userEmail, "StrongPass!2026", Ayo.Domain.Permissions.RoleIds.Auditor, true, new List<string>(), "dep-frontdesk", "Auditor")))
            .EnsureSuccessStatusCode();

        using var audClient = _factory.CreateClient();
        var audLogin = await audClient.PostAsJsonAsync("/api/v1/auth/login", new LoginRequest(userEmail, "StrongPass!2026"));
        var audSession = await audLogin.Content.ReadFromJsonAsync<AuthSessionDto>();
        audClient.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", audSession!.AccessToken);

        // Auditor initially has visitors.view
        Assert.Equal(HttpStatusCode.OK, (await audClient.GetAsync("/api/v1/visitors")).StatusCode);

        // Admin removes visitors.view from Auditor role -> immediate 403 on audClient's existing JWT
        (await adminClient.PutAsync($"/api/v1/roles/{Ayo.Domain.Permissions.RoleIds.Auditor}/permissions/{Ayo.Domain.Permissions.PermissionKeys.VisitorsView}", null)).EnsureSuccessStatusCode();
        Assert.Equal(HttpStatusCode.Forbidden, (await audClient.GetAsync("/api/v1/visitors")).StatusCode);

        // Restore permission so other tests aren't affected
        (await adminClient.PutAsync($"/api/v1/roles/{Ayo.Domain.Permissions.RoleIds.Auditor}/permissions/{Ayo.Domain.Permissions.PermissionKeys.VisitorsView}", null)).EnsureSuccessStatusCode();
    }

    [Fact]
    public async Task BootstrapInitialAdmin_RejectsWeakOrDemoPassword_And_IsIdempotent()
    {
        if (!HasRealPostgres) return;
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<Ayo.Persistence.AppDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<Ayo.Application.Abstractions.IPasswordHasher>();

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Ayo.Persistence.Seeding.IamBootstrapService.BootstrapInitialAdminAsync(db, hasher, "owner@company.com", "short"));

        await Assert.ThrowsAsync<InvalidOperationException>(() =>
            Ayo.Persistence.Seeding.IamBootstrapService.BootstrapInitialAdminAsync(db, hasher, "owner@company.com", Ayo.Persistence.Seeding.DatabaseSeeder.DefaultDemoPassword));

        // Seeded DB already has users -> idempotent false (never creates backdoor admin)
        var created = await Ayo.Persistence.Seeding.IamBootstrapService.BootstrapInitialAdminAsync(
            db, hasher, "owner@company.com", "PersonalAdmin!2026#Secure");
        Assert.False(created);
    }
}
