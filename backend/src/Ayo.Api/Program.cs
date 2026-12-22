using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading.RateLimiting;
using Ayo.Api.Middleware;
using Ayo.Application.Abstractions;
using Ayo.Application.Admin;
using Ayo.Application.Analytics;
using Ayo.Application.Auth;
using Ayo.Application.Badges;
using Ayo.Application.Iam;
using Ayo.Application.Invitations;
using Ayo.Application.Locations;
using Ayo.Application.Public;
using Ayo.Application.Security;
using Ayo.Application.Visitors;
using Ayo.Application.Visits;
using Ayo.Domain.Common;
using Ayo.Infrastructure.Security;
using Ayo.Infrastructure.Services;
using Ayo.Persistence;
using Ayo.Persistence.Seeding;
using FluentValidation;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using Microsoft.OpenApi.Models;

var builder = WebApplication.CreateBuilder(args);

var connStr = builder.Configuration.GetConnectionString("DefaultConnection")
    ?? Environment.GetEnvironmentVariable("AYO_CONNECTION_STRING")
    ?? "Host=localhost;Port=5432;Database=ayo_vms;Username=postgres;Password=postgres";

builder.Services.AddDbContext<AppDbContext>(opt => opt.UseNpgsql(connStr));
builder.Services.AddScoped<IAppDbContext>(sp => sp.GetRequiredService<AppDbContext>());

builder.Services.AddHttpContextAccessor();
builder.Services.AddMemoryCache();
builder.Services.AddHttpClient();
builder.Services.AddSingleton<IClock, SystemClock>();
builder.Services.AddScoped<ITenantContext, HttpTenantContext>();
builder.Services.AddSingleton<IPasswordHasher, Pbkdf2PasswordHasher>();
builder.Services.AddSingleton<ITokenService, JwtTokenService>();
builder.Services.AddSingleton<IQrTokenService, HmacQrTokenService>();
builder.Services.AddSingleton<ISecretProtector, DataProtectionSecretProtector>();

var dpKeysPath = builder.Configuration["DataProtection:KeysPath"]
    ?? Path.Combine(builder.Environment.ContentRootPath, "App_Data", "dpkeys");
Directory.CreateDirectory(dpKeysPath);
var dpBuilder = builder.Services.AddDataProtection()
    .SetApplicationName("Ayo.UnifiedIam")
    .PersistKeysToFileSystem(new DirectoryInfo(dpKeysPath));

static X509Certificate2? LoadCertificate(IConfiguration config, string pathKey, string base64Key, string passwordKey)
{
    var path = config[pathKey];
    var password = config[passwordKey];
    if (!string.IsNullOrWhiteSpace(path))
        return X509CertificateLoader.LoadPkcs12FromFile(path, password);

    var base64 = config[base64Key];
    if (!string.IsNullOrWhiteSpace(base64))
    {
        var cleaned = new string(base64.Where(c => !char.IsWhiteSpace(c)).ToArray()).Trim('"', '\'');
        var eqIdx = cleaned.IndexOf('=');
        if (eqIdx > 0 && eqIdx < 64 && eqIdx < cleaned.Length - 2)
            cleaned = cleaned[(eqIdx + 1)..];
        try
        {
            return X509CertificateLoader.LoadPkcs12(Convert.FromBase64String(cleaned), password);
        }
        catch (FormatException ex)
        {
            throw new FormatException($"Invalid Base64 in '{base64Key}' (length={cleaned.Length}, mod4={cleaned.Length % 4}). Re-copy the full value without quotes or truncation.", ex);
        }
    }

    return null;
}

var dpCert = LoadCertificate(builder.Configuration, "DataProtection:CertificatePath", "DataProtection:CertificateBase64", "DataProtection:CertificatePassword");
var useDpapi = builder.Configuration.GetValue<bool>("DataProtection:UseWindowsDpapi");
if (dpCert is not null)
{
    dpBuilder.ProtectKeysWithCertificate(dpCert);
}
else if (useDpapi && OperatingSystem.IsWindows())
{
    dpBuilder.ProtectKeysWithDpapi(protectToLocalMachine: false);
}
else if (!builder.Environment.IsDevelopment() && !builder.Environment.IsEnvironment("Testing"))
{
    throw new InvalidOperationException(
        "DataProtection:CertificatePath (ou DataProtection:UseWindowsDpapi sous Windows) est obligatoire hors Development/Testing.");
}
builder.Services.AddScoped<IAuditService, AuditService>();
builder.Services.AddScoped<INotificationService, NotificationService>();

// Application Services
builder.Services.AddScoped<AuthService>();
builder.Services.AddScoped<VisitorService>();
builder.Services.AddScoped<VisitAndCheckInService>();
builder.Services.AddScoped<InvitationAndApprovalService>();
builder.Services.AddScoped<BadgeService>();
builder.Services.AddScoped<LocationAndPeopleService>();
builder.Services.AddScoped<SecurityAndNotificationsService>();
builder.Services.AddScoped<AnalyticsService>();
builder.Services.AddScoped<AdminService>();
builder.Services.AddScoped<PublicKioskService>();
builder.Services.AddScoped<IamIdentityService>();
builder.Services.AddScoped<IamLegacySyncService>();
builder.Services.AddScoped<AuthorizationEngineService>();
builder.Services.AddScoped<IAuthorizationEngine>(sp => sp.GetRequiredService<AuthorizationEngineService>());
builder.Services.AddScoped<IamAuthEnterpriseService>();
builder.Services.AddScoped<WebAuthnService>();
builder.Services.AddScoped<IamAppsAndGovernanceService>();
builder.Services.AddScoped<IamProvisioningAndPhysicalService>();

static string[] ResolveOrigins(IConfiguration config, string sectionKey, string envVarName, string[] fallback)
{
    var fromSection = config.GetSection(sectionKey).Get<string[]>() ?? [];
    var fromEnv = (Environment.GetEnvironmentVariable(envVarName) ?? "")
        .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    var merged = fromSection.Concat(fromEnv).Where(o => !string.IsNullOrWhiteSpace(o)).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
    return merged.Length > 0 ? merged : fallback;
}

var allowedOriginsForFido = ResolveOrigins(
    builder.Configuration,
    "WebAuthn:Origins",
    "WEBAUTHN_ORIGINS",
    ResolveOrigins(builder.Configuration, "Cors:AllowedOrigins", "CORS_ALLOWED_ORIGINS", ["http://localhost:3000", "http://127.0.0.1:3000", "http://localhost:5173"]));
builder.Services.AddFido2(options =>
{
    var rpid = builder.Configuration["WebAuthn:ServerDomain"];
    options.RPID = string.IsNullOrWhiteSpace(rpid) ? "localhost" : rpid;
    options.RPName = builder.Configuration["WebAuthn:ServerName"] ?? "AYO Unified IAM";
    options.Origins = new HashSet<string>(allowedOriginsForFido);
    options.TimestampDriftTolerance = 300000;
});

builder.Services.AddOpenIddict()
    .AddCore(options =>
    {
        options.UseEntityFrameworkCore().UseDbContext<AppDbContext>();
    })
    .AddServer(options =>
    {
        options.SetAuthorizationEndpointUris("/connect/authorize")
            .SetTokenEndpointUris("/connect/token")
            .SetUserInfoEndpointUris("/connect/userinfo")
            .SetIntrospectionEndpointUris("/connect/introspect")
            .SetRevocationEndpointUris("/connect/revoke")
            .SetEndSessionEndpointUris("/connect/endsession");

        options.AllowAuthorizationCodeFlow()
            .RequireProofKeyForCodeExchange()
            .AllowClientCredentialsFlow()
            .AllowRefreshTokenFlow();

        options.RegisterScopes("openid", "profile", "email", "roles", "ayo.api");

        var signingCert = LoadCertificate(builder.Configuration, "OpenIddict:SigningCertPath", "OpenIddict:SigningCertBase64", "OpenIddict:SigningCertPassword");
        var encryptionCert = LoadCertificate(builder.Configuration, "OpenIddict:EncryptionCertPath", "OpenIddict:EncryptionCertBase64", "OpenIddict:EncryptionCertPassword");

        if (signingCert is not null && encryptionCert is not null)
        {
            options.AddSigningCertificate(signingCert);
            options.AddEncryptionCertificate(encryptionCert);

            var prevSigningCert = LoadCertificate(builder.Configuration, "OpenIddict:PreviousSigningCertPath", "OpenIddict:PreviousSigningCertBase64", "OpenIddict:PreviousSigningCertPassword");
            if (prevSigningCert is not null)
                options.AddSigningCertificate(prevSigningCert);

            var prevEncryptionCert = LoadCertificate(builder.Configuration, "OpenIddict:PreviousEncryptionCertPath", "OpenIddict:PreviousEncryptionCertBase64", "OpenIddict:PreviousEncryptionCertPassword");
            if (prevEncryptionCert is not null)
                options.AddEncryptionCertificate(prevEncryptionCert);
        }
        else if (builder.Environment.IsDevelopment() || builder.Environment.IsEnvironment("Testing"))
        {
            options.AddEphemeralEncryptionKey()
                .AddEphemeralSigningKey();
        }
        else
        {
            throw new InvalidOperationException(
                "OpenIddict:SigningCertPath et OpenIddict:EncryptionCertPath sont obligatoires hors Development/Testing.");
        }

        options.UseAspNetCore()
            .EnableAuthorizationEndpointPassthrough()
            .EnableTokenEndpointPassthrough()
            .EnableUserInfoEndpointPassthrough()
            .EnableEndSessionEndpointPassthrough()
            .DisableTransportSecurityRequirement();
    });

builder.Services.AddValidatorsFromAssemblyContaining<LoginRequestValidator>();

// JWT Authentication
var jwtKey = builder.Configuration["Jwt:SigningKey"]
    ?? throw new InvalidOperationException("Jwt:SigningKey is required.");
var jwtIssuer = builder.Configuration["Jwt:Issuer"] ?? "Ayo.Api";
var jwtAudience = builder.Configuration["Jwt:Audience"] ?? "Ayo.Frontend";

builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidIssuer = jwtIssuer,
            ValidateAudience = true,
            ValidAudience = jwtAudience,
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromSeconds(30)
        };
    });

builder.Services.AddAuthorization();

// Rate Limiting
builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddFixedWindowLimiter("auth", opt =>
    {
        opt.Window = TimeSpan.FromMinutes(1);
        opt.PermitLimit = builder.Environment.IsEnvironment("Testing") ? 200 : 15;
        opt.QueueLimit = 0;
    });
    options.AddFixedWindowLimiter("public", opt =>
    {
        opt.Window = TimeSpan.FromMinutes(1);
        opt.PermitLimit = 40;
        opt.QueueLimit = 0;
    });
});

// Restrictive CORS
var allowedOrigins = ResolveOrigins(
    builder.Configuration,
    "Cors:AllowedOrigins",
    "CORS_ALLOWED_ORIGINS",
    ["http://localhost:3000", "http://127.0.0.1:3000"]);

builder.Services.AddCors(options =>
{
    options.AddPolicy("FrontendPolicy", policy =>
    {
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod()
            .AllowCredentials();
    });
});

builder.Services.AddControllers(options =>
    {
        options.Filters.Add<FluentValidationActionFilter>();
    })
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
    });
builder.Services.AddHealthChecks();
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen(c =>
{
    c.SwaggerDoc("v1", new OpenApiInfo { Title = "AYO Visitor Management API", Version = "v1" });
    c.AddSecurityDefinition("Bearer", new OpenApiSecurityScheme
    {
        Type = SecuritySchemeType.Http,
        Scheme = "bearer",
        BearerFormat = "JWT",
        Description = "Entrez votre Access Token JWT."
    });
    c.AddSecurityRequirement(new OpenApiSecurityRequirement
    {
        {
            new OpenApiSecurityScheme
            {
                Reference = new OpenApiReference { Type = ReferenceType.SecurityScheme, Id = "Bearer" }
            },
            Array.Empty<string>()
        }
    });
});

var app = builder.Build();

var forwardedOptions = new ForwardedHeadersOptions
{
    ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto
};
var knownProxies = builder.Configuration.GetSection("ReverseProxy:KnownProxies").Get<string[]>();
var knownNetworks = builder.Configuration.GetSection("ReverseProxy:KnownNetworks").Get<string[]>();
if (knownProxies is { Length: > 0 } || knownNetworks is { Length: > 0 })
{
    forwardedOptions.KnownIPNetworks.Clear();
    forwardedOptions.KnownProxies.Clear();
    if (knownProxies is { Length: > 0 })
    {
        foreach (var proxyIp in knownProxies)
        {
            if (System.Net.IPAddress.TryParse(proxyIp, out var ip))
                forwardedOptions.KnownProxies.Add(ip);
        }
    }
    if (knownNetworks is { Length: > 0 })
    {
        foreach (var cidr in knownNetworks)
        {
            var parts = cidr.Split('/');
            if (parts.Length == 2 && System.Net.IPAddress.TryParse(parts[0], out var prefix) && int.TryParse(parts[1], out var prefixLen))
                forwardedOptions.KnownIPNetworks.Add(new System.Net.IPNetwork(prefix, prefixLen));
        }
    }
}
else if (builder.Configuration.GetValue<bool>("ReverseProxy:TrustForwardedHeaders"))
{
    forwardedOptions.KnownIPNetworks.Clear();
    forwardedOptions.KnownProxies.Clear();
}
app.UseForwardedHeaders(forwardedOptions);

if (!app.Environment.IsDevelopment())
{
    app.UseHsts();
}

app.UseMiddleware<GlobalExceptionMiddleware>();

// Correlation ID & Security Headers
app.Use(async (ctx, next) =>
{
    var correlationId = ctx.Request.Headers["X-Correlation-Id"].FirstOrDefault();
    if (string.IsNullOrWhiteSpace(correlationId))
        correlationId = $"ayo-{Guid.NewGuid():N}"[..16];
    ctx.Items["CorrelationId"] = correlationId;
    ctx.Response.Headers["X-Correlation-Id"] = correlationId;
    ctx.Response.Headers["X-Content-Type-Options"] = "nosniff";
    ctx.Response.Headers["X-Frame-Options"] = "DENY";
    ctx.Response.Headers["Referrer-Policy"] = "no-referrer";
    await next();
});

if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

app.UseCors("FrontendPolicy");
app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapHealthChecks("/health");

// Controlled Migrations & Seeding (Development / Testing only)
if (app.Environment.IsDevelopment() || app.Environment.IsEnvironment("Testing"))
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
    var qr = scope.ServiceProvider.GetRequiredService<IQrTokenService>();
    var secretProtector = scope.ServiceProvider.GetRequiredService<ISecretProtector>();
    await db.Database.MigrateAsync();
    await DatabaseSeeder.SeedAsync(db, hasher, qr);
    await IamBootstrapService.EnsureInitializedAsync(db);
    await IamBootstrapService.MigrateLegacyTotpSecretsAsync(db, secretProtector);
}
else
{
    var autoMigrate = app.Configuration.GetValue<bool>("BootstrapAdmin:AutoMigrate")
        || string.Equals(Environment.GetEnvironmentVariable("AYO_AUTO_MIGRATE"), "true", StringComparison.OrdinalIgnoreCase);
    var bootEmail = app.Configuration["BootstrapAdmin:Email"]
        ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_ADMIN_EMAIL");
    var bootPassword = app.Configuration["BootstrapAdmin:Password"]
        ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_ADMIN_PASSWORD");

    if (autoMigrate || (!string.IsNullOrWhiteSpace(bootEmail) && !string.IsNullOrWhiteSpace(bootPassword)))
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("Ayo.Bootstrap");
        if (autoMigrate)
        {
            await db.Database.MigrateAsync();
        }
        if (!string.IsNullOrWhiteSpace(bootEmail) && !string.IsNullOrWhiteSpace(bootPassword))
        {
            var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher>();
            var created = await IamBootstrapService.BootstrapInitialAdminAsync(
                db,
                hasher,
                bootEmail,
                bootPassword,
                app.Configuration["BootstrapAdmin:OrganizationName"] ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_ORG_NAME"),
                app.Configuration["BootstrapAdmin:FirstName"] ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_ADMIN_FIRSTNAME"),
                app.Configuration["BootstrapAdmin:LastName"] ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_ADMIN_LASTNAME"),
                app.Configuration["BootstrapAdmin:SiteName"] ?? Environment.GetEnvironmentVariable("AYO_BOOTSTRAP_SITE_NAME"));
            if (created)
            {
                logger.LogInformation("Initial SuperAdmin account created for {Email}.", bootEmail.Trim().ToLowerInvariant());
            }
        }
    }
}

app.Run();

public partial class Program { }
