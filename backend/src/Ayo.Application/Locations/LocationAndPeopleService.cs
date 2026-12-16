using Ayo.Application.Abstractions;
using Ayo.Application.Iam;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Locations;

public sealed class LocationAndPeopleService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IamLegacySyncService _iamSync;

    public LocationAndPeopleService(IAppDbContext db, ITenantContext tenant, IAuditService audit, IamLegacySyncService iamSync)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _iamSync = iamSync;
    }

    public async Task<IReadOnlyList<Site>> ListSitesAsync(CancellationToken ct)
    {
        var query = _db.Sites.AsNoTracking().AsQueryable();
        if (!_tenant.AllSitesAccess)
            query = query.Where(s => _tenant.AllowedSiteIds.Contains(s.Id));
        return await query.OrderBy(s => s.Name).ToListAsync(ct);
    }

    public async Task<Site> CreateSiteAsync(Site input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var code = input.Code.Trim().ToUpperInvariant();
        if (await _db.Sites.AnyAsync(s => s.Code == code, ct))
            throw new ConflictException($"Un site avec le code {code} existe déjà.");

        input.Id = $"site-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        input.Code = code;
        _db.Sites.Add(input);
        _audit.Record(orgId, "SITE_CREATED", "Site", input.Id, $"Site {input.Name} créé.", input.Id);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public async Task<Site> UpdateSiteAsync(string id, Site patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!_tenant.HasSiteAccess(id)) throw new ForbiddenException("Accès refusé à ce site.");
        var site = await _db.Sites.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new NotFoundException("Site introuvable.");

        site.Name = patch.Name;
        site.Address = patch.Address;
        site.City = patch.City;
        site.Country = patch.Country;
        site.Timezone = patch.Timezone;
        site.OpeningHours = patch.OpeningHours;
        site.MainReceptionName = patch.MainReceptionName;
        site.Status = patch.Status;

        _audit.Record(orgId, "SITE_UPDATED", "Site", site.Id, $"Site {site.Name} modifié.", site.Id);
        await _db.SaveChangesAsync(ct);
        return site;
    }

    public async Task DeleteSiteAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var site = await _db.Sites.FirstOrDefaultAsync(s => s.Id == id, ct)
            ?? throw new NotFoundException("Site introuvable.");

        if (await _db.Buildings.AnyAsync(b => b.SiteId == id, ct) ||
            await _db.Visits.AnyAsync(v => v.SiteId == id, ct))
            throw new ConflictException("Impossible de supprimer ce site : des bâtiments ou visites y sont rattachés.");

        _db.Sites.Remove(site);
        _audit.Record(orgId, "SITE_DELETED", "Site", id, $"Site {site.Name} supprimé.");
        await _db.SaveChangesAsync(ct);
    }

    public Task<List<Building>> ListBuildingsAsync(string? siteId, CancellationToken ct)
    {
        var q = _db.Buildings.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all") q = q.Where(b => b.SiteId == siteId);
        return q.OrderBy(b => b.Name).ToListAsync(ct);
    }

    public async Task<Building> CreateBuildingAsync(Building input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!await _db.Sites.AnyAsync(s => s.Id == input.SiteId, ct))
            throw new NotFoundException("Site parent introuvable.");
        input.Id = $"bld-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.Buildings.Add(input);
        _audit.Record(orgId, "BUILDING_CREATED", "Building", input.Id, $"Bâtiment {input.Name} créé.", input.SiteId);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public async Task DeleteBuildingAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var b = await _db.Buildings.FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Bâtiment introuvable.");
        if (await _db.Floors.AnyAsync(f => f.BuildingId == id, ct) ||
            await _db.Visits.AnyAsync(v => v.BuildingId == id, ct))
            throw new ConflictException("Impossible de supprimer ce bâtiment : des étages ou visites y sont rattachés.");
        _db.Buildings.Remove(b);
        _audit.Record(orgId, "BUILDING_DELETED", "Building", id, $"Bâtiment {b.Name} supprimé.", b.SiteId);
        await _db.SaveChangesAsync(ct);
    }

    public Task<List<Floor>> ListFloorsAsync(CancellationToken ct)
        => _db.Floors.AsNoTracking().OrderBy(f => f.LevelNumber).ToListAsync(ct);

    public async Task<Floor> CreateFloorAsync(Floor input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!await _db.Buildings.AnyAsync(b => b.Id == input.BuildingId, ct))
            throw new NotFoundException("Bâtiment parent introuvable.");
        input.Id = $"flr-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.Floors.Add(input);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public Task<List<Zone>> ListZonesAsync(CancellationToken ct)
        => _db.Zones.AsNoTracking().OrderBy(z => z.Name).ToListAsync(ct);

    public async Task<Zone> CreateZoneAsync(Zone input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!await _db.Floors.AnyAsync(f => f.Id == input.FloorId, ct))
            throw new NotFoundException("Étage parent introuvable.");
        input.Id = $"zon-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.Zones.Add(input);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public Task<List<ReceptionDesk>> ListDesksAsync(CancellationToken ct)
        => _db.ReceptionDesks.AsNoTracking().OrderBy(d => d.Name).ToListAsync(ct);

    public async Task<ReceptionDesk> CreateDeskAsync(ReceptionDesk input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        input.Id = $"desk-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.ReceptionDesks.Add(input);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public Task<List<Department>> ListDepartmentsAsync(CancellationToken ct)
        => _db.Departments.AsNoTracking().OrderBy(d => d.Name).ToListAsync(ct);

    public Task<List<Employee>> ListEmployeesAsync(string? siteId, CancellationToken ct)
    {
        var q = _db.Employees.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(siteId) && siteId != "all") q = q.Where(e => e.SiteId == siteId);
        return q.OrderBy(e => e.LastName).ThenBy(e => e.FirstName).ToListAsync(ct);
    }

    public async Task<Employee> CreateEmployeeAsync(Employee input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        input.Id = $"emp-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.Employees.Add(input);
        await _iamSync.SyncEmployeeAsync(input, ct);
        _audit.Record(orgId, "EMPLOYEE_CREATED", "Employee", input.Id, $"Employé {input.FirstName} {input.LastName} créé.", input.SiteId);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public async Task<Employee> UpdateEmployeeAsync(string id, Employee patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var emp = await _db.Employees.FirstOrDefaultAsync(e => e.Id == id, ct)
            ?? throw new NotFoundException("Employé introuvable.");
        emp.FirstName = patch.FirstName;
        emp.LastName = patch.LastName;
        emp.Email = patch.Email;
        emp.Phone = patch.Phone;
        emp.DepartmentId = patch.DepartmentId;
        emp.RoleTitle = patch.RoleTitle;
        emp.SiteId = patch.SiteId;
        emp.Status = patch.Status;
        emp.Availability = patch.Availability;
        emp.IsHost = patch.IsHost;
        emp.NotifyInApp = patch.NotifyInApp;
        await _iamSync.SyncEmployeeAsync(emp, ct);
        _audit.Record(orgId, "EMPLOYEE_UPDATED", "Employee", emp.Id, $"Employé {emp.FirstName} {emp.LastName} mis à jour.", emp.SiteId);
        await _db.SaveChangesAsync(ct);
        return emp;
    }
}
