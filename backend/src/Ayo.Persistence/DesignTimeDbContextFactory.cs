using Ayo.Domain.Common;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace Ayo.Persistence;

public sealed class DesignTimeDbContextFactory : IDesignTimeDbContextFactory<AppDbContext>
{
    public AppDbContext CreateDbContext(string[] args)
    {
        var connStr = Environment.GetEnvironmentVariable("AYO_CONNECTION_STRING")
            ?? "Host=localhost;Port=5432;Database=ayo_vms;Username=postgres;Password=postgres";

        var optionsBuilder = new DbContextOptionsBuilder<AppDbContext>();
        optionsBuilder.UseNpgsql(connStr);

        return new AppDbContext(optionsBuilder.Options, new DesignTimeTenantContext());
    }

    private sealed class DesignTimeTenantContext : ITenantContext
    {
        public string? OrganizationId => null;
        public string? UserId => null;
        public string? SessionId => null;
        public string? ActorName => "EFDesignTime";
        public string? ActorRole => "System";
        public bool IsAuthenticated => false;
        public bool AllSitesAccess => true;
        public IReadOnlyCollection<string> AllowedSiteIds => Array.Empty<string>();
        public IReadOnlyCollection<string> Permissions => Array.Empty<string>();
        public bool HasSiteAccess(string siteId) => true;
        public bool HasPermission(string permission) => true;
    }
}
