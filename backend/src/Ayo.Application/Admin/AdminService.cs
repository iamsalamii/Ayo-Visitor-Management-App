using Ayo.Application.Abstractions;
using Ayo.Application.Iam;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Admin;

public sealed record CreateUserRequest(
    string FirstName, string LastName, string Email, string Password,
    string RoleId, bool AllSitesAccess, List<string> AllowedSiteIds,
    string DepartmentId, string Title);

public sealed record UpdateUserRequest(
    string FirstName, string LastName, string RoleId, bool AllSitesAccess,
    List<string> AllowedSiteIds, string DepartmentId, bool Active, string Title);

public sealed record RoleDto(string Id, string Code, string Name, string NameEn, string Description, string DescriptionEn, bool IsSystem, IReadOnlyList<string> Permissions);

public sealed class AdminService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IPasswordHasher _passwordHasher;
    private readonly IAuditService _audit;
    private readonly IClock _clock;
    private readonly IamLegacySyncService _iamSync;

    public AdminService(
        IAppDbContext db, ITenantContext tenant, IPasswordHasher passwordHasher, IAuditService audit, IClock clock, IamLegacySyncService iamSync)
    {
        _db = db;
        _tenant = tenant;
        _passwordHasher = passwordHasher;
        _audit = audit;
        _clock = clock;
        _iamSync = iamSync;
    }

    public async Task<CompanySettings> GetCompanySettingsAsync(CancellationToken ct)
        => await _db.CompanySettings.AsNoTracking().FirstOrDefaultAsync(ct)
           ?? throw new NotFoundException("Paramètres société introuvables.");

    public async Task<CompanySettings> UpdateCompanySettingsAsync(CompanySettings patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var cs = await _db.CompanySettings.FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Paramètres société introuvables.");
        cs.Name = patch.Name;
        cs.LegalName = patch.LegalName;
        cs.Address = patch.Address;
        cs.Country = patch.Country;
        cs.ContactEmail = patch.ContactEmail;
        cs.ContactPhone = patch.ContactPhone;
        cs.DefaultLanguage = patch.DefaultLanguage;
        cs.DefaultTimezone = patch.DefaultTimezone;
        cs.DateFormat = patch.DateFormat;
        cs.RequireVisitorEmail = patch.RequireVisitorEmail;
        cs.RequireVisitorPhone = patch.RequireVisitorPhone;
        cs.RequireVisitorCompany = patch.RequireVisitorCompany;
        cs.RequireDocumentRef = patch.RequireDocumentRef;
        _audit.Record(orgId, "COMPANY_SETTINGS_UPDATED", "CompanySettings", orgId, "Paramètres société mis à jour.");
        await _db.SaveChangesAsync(ct);
        return cs;
    }

    public async Task<PrivacySettings> GetPrivacySettingsAsync(CancellationToken ct)
        => await _db.PrivacySettings.AsNoTracking().FirstOrDefaultAsync(ct)
           ?? throw new NotFoundException("Paramètres confidentialité introuvables.");

    public async Task<PrivacySettings> UpdatePrivacySettingsAsync(PrivacySettings patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var ps = await _db.PrivacySettings.FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Paramètres confidentialité introuvables.");
        ps.RetentionDays = Math.Clamp(patch.RetentionDays, 7, 3650);
        ps.MaskDocumentReferences = patch.MaskDocumentReferences;
        ps.ShowVisitorDirectoryToAllHosts = patch.ShowVisitorDirectoryToAllHosts;
        ps.RequireExplicitGdprConsent = patch.RequireExplicitGdprConsent;
        ps.PolicySummary = patch.PolicySummary;
        _audit.Record(orgId, "PRIVACY_SETTINGS_UPDATED", "PrivacySettings", orgId, "Politique RGPD mise à jour.");
        await _db.SaveChangesAsync(ct);
        return ps;
    }

    public Task<List<VisitorType>> ListVisitorTypesAsync(CancellationToken ct)
        => _db.VisitorTypes.AsNoTracking().OrderBy(t => t.LabelFr).ToListAsync(ct);

    public async Task<VisitorType> CreateVisitorTypeAsync(VisitorType input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        input.Id = $"vt-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.VisitorTypes.Add(input);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public async Task<VisitorType> UpdateVisitorTypeAsync(string id, VisitorType patch, CancellationToken ct)
    {
        var vt = await _db.VisitorTypes.FirstOrDefaultAsync(t => t.Id == id, ct)
            ?? throw new NotFoundException("Type de visiteur introuvable.");
        vt.LabelFr = patch.LabelFr;
        vt.LabelEn = patch.LabelEn;
        vt.Color = patch.Color;
        vt.RequiresApprovalByDefault = patch.RequiresApprovalByDefault;
        vt.RequiresEscort = patch.RequiresEscort;
        vt.BadgeTemplateId = patch.BadgeTemplateId;
        vt.Active = patch.Active;
        await _db.SaveChangesAsync(ct);
        return vt;
    }

    public Task<List<VisitPurpose>> ListVisitPurposesAsync(CancellationToken ct)
        => _db.VisitPurposes.AsNoTracking().OrderBy(p => p.LabelFr).ToListAsync(ct);

    public async Task<VisitPurpose> CreateVisitPurposeAsync(VisitPurpose input, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        input.Id = $"pur-{Guid.NewGuid():N}"[..16];
        input.OrganizationId = orgId;
        _db.VisitPurposes.Add(input);
        await _db.SaveChangesAsync(ct);
        return input;
    }

    public async Task<VisitPurpose> UpdateVisitPurposeAsync(string id, VisitPurpose patch, CancellationToken ct)
    {
        var p = await _db.VisitPurposes.FirstOrDefaultAsync(x => x.Id == id, ct)
            ?? throw new NotFoundException("Motif introuvable.");
        p.LabelFr = patch.LabelFr;
        p.LabelEn = patch.LabelEn;
        p.DefaultDurationMinutes = patch.DefaultDurationMinutes;
        p.RequiresComplianceSignature = patch.RequiresComplianceSignature;
        p.Active = patch.Active;
        await _db.SaveChangesAsync(ct);
        return p;
    }

    public Task<List<WorkflowConfig>> ListWorkflowsAsync(CancellationToken ct)
        => _db.WorkflowConfigs.AsNoTracking().ToListAsync(ct);

    public async Task<WorkflowConfig> UpdateWorkflowAsync(string id, WorkflowConfig patch, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var wf = await _db.WorkflowConfigs.FirstOrDefaultAsync(w => w.Id == id, ct)
            ?? throw new NotFoundException("Workflow introuvable.");
        wf.RequireApprovalForWalkIn = patch.RequireApprovalForWalkIn;
        wf.RequireHostApproval = patch.RequireHostApproval;
        wf.RequireManagerApprovalForRestrictedZones = patch.RequireManagerApprovalForRestrictedZones;
        wf.AllowSpontaneousCheckIn = patch.AllowSpontaneousCheckIn;
        wf.InvitationValidityDays = patch.InvitationValidityDays;
        wf.MaxVisitDurationMinutes = patch.MaxVisitDurationMinutes;
        wf.RequireBadgeForCheckIn = patch.RequireBadgeForCheckIn;
        wf.RequireComplianceSignature = patch.RequireComplianceSignature;
        _audit.Record(orgId, "WORKFLOW_UPDATED", "WorkflowConfig", wf.Id, $"Workflow {wf.SiteId} mis à jour.");
        await _db.SaveChangesAsync(ct);
        return wf;
    }

    public async Task<IReadOnlyList<object>> ListUsersAsync(CancellationToken ct)
    {
        var users = await _db.Users.AsNoTracking().Include(u => u.AllowedSites).OrderBy(u => u.LastName).ToListAsync(ct);
        return users.Select(u => (object)new
        {
            u.Id, u.OrganizationId, u.FirstName, u.LastName, u.Email, u.RoleId,
            AllowedSiteIds = u.AllowedSites.Select(s => s.SiteId).ToList(),
            u.AllSitesAccess, u.DepartmentId, u.Active, u.AvatarInitials, u.Title
        }).ToList();
    }

    public async Task<object> CreateUserAsync(CreateUserRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (req.RoleId == RoleIds.SuperAdmin && _tenant.ActorRole != RoleIds.SuperAdmin)
            throw new ForbiddenException("Seul un Super Administrateur peut attribuer le rôle Super Administrateur.");

        var roleExists = await _db.Roles.AnyAsync(r => r.Id == req.RoleId && r.OrganizationId == orgId, ct);
        if (!roleExists) throw new BusinessRuleException("Rôle invalide pour cette organisation.");

        var requestedSites = req.AllowedSiteIds ?? new();
        if (requestedSites.Count > 0)
        {
            var validSitesCount = await _db.Sites.CountAsync(s => s.OrganizationId == orgId && requestedSites.Contains(s.Id), ct);
            if (validSitesCount != requestedSites.Distinct().Count())
                throw new ForbiddenException("Un ou plusieurs sites sélectionnés n'appartiennent pas à l'organisation.");
        }

        var email = req.Email.Trim().ToLowerInvariant();
        if (await _db.Users.AnyAsync(u => u.OrganizationId == orgId && u.Email.ToLower() == email, ct))
            throw new ConflictException("Un utilisateur avec cet e-mail existe déjà.");

        var userId = $"usr-{Guid.NewGuid():N}"[..16];
        var initials = $"{(req.FirstName.Length > 0 ? req.FirstName[0] : 'U')}{(req.LastName.Length > 0 ? req.LastName[0] : 'S')}".ToUpperInvariant();
        var user = new User
        {
            Id = userId,
            OrganizationId = orgId,
            FirstName = req.FirstName.Trim(),
            LastName = req.LastName.Trim(),
            Email = email,
            PasswordHash = _passwordHasher.Hash(req.Password),
            RoleId = req.RoleId,
            AllSitesAccess = req.AllSitesAccess,
            DepartmentId = req.DepartmentId,
            Active = true,
            AvatarInitials = initials,
            Title = req.Title.Trim(),
            CreatedAt = _clock.UtcNow,
            AllowedSites = (req.AllowedSiteIds ?? new()).Select(s => new UserAllowedSite { UserId = userId, SiteId = s }).ToList()
        };
        _db.Users.Add(user);
        await _iamSync.SyncUserAsync(user, isNew: true, ct);
        _audit.Record(orgId, "USER_CREATED", "User", user.Id, $"Utilisateur {user.Email} créé ({user.RoleId}).");
        await _db.SaveChangesAsync(ct);
        return new { user.Id, user.Email, user.RoleId, user.Active };
    }

    public async Task UpdateUserAsync(string id, UpdateUserRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var user = await _db.Users.Include(u => u.AllowedSites)
            .FirstOrDefaultAsync(u => u.Id == id && u.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Utilisateur introuvable.");

        if ((req.RoleId == RoleIds.SuperAdmin || user.RoleId == RoleIds.SuperAdmin) && _tenant.ActorRole != RoleIds.SuperAdmin)
            throw new ForbiddenException("Seul un Super Administrateur peut modifier un compte Super Administrateur.");

        var roleExists = await _db.Roles.AnyAsync(r => r.Id == req.RoleId && r.OrganizationId == orgId, ct);
        if (!roleExists) throw new BusinessRuleException("Rôle invalide pour cette organisation.");

        var requestedSites = req.AllowedSiteIds ?? new();
        if (requestedSites.Count > 0)
        {
            var validSitesCount = await _db.Sites.CountAsync(s => s.OrganizationId == orgId && requestedSites.Contains(s.Id), ct);
            if (validSitesCount != requestedSites.Distinct().Count())
                throw new ForbiddenException("Un ou plusieurs sites sélectionnés n'appartiennent pas à l'organisation.");
        }

        user.FirstName = req.FirstName.Trim();
        user.LastName = req.LastName.Trim();
        user.RoleId = req.RoleId;
        user.AllSitesAccess = req.AllSitesAccess;
        user.DepartmentId = req.DepartmentId;
        user.Active = req.Active;
        user.Title = req.Title.Trim();

        user.AllowedSites.Clear();
        foreach (var s in req.AllowedSiteIds ?? new())
            user.AllowedSites.Add(new UserAllowedSite { UserId = user.Id, SiteId = s });

        await _iamSync.SyncUserAsync(user, isNew: false, ct);
        _audit.Record(orgId, "USER_UPDATED", "User", user.Id, $"Utilisateur {user.Email} mis à jour.");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<RoleDto>> ListRolesAsync(CancellationToken ct)
    {
        var roles = await _db.Roles.AsNoTracking().Include(r => r.RolePermissions).ToListAsync(ct);
        return roles.Select(r => new RoleDto(
            r.Id, r.Code, r.Name, r.NameEn, r.Description, r.DescriptionEn, r.IsSystem,
            r.RolePermissions.Select(p => p.PermissionKey).ToList())).ToList();
    }

    public async Task ToggleRolePermissionAsync(string roleId, string permissionKey, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        if (!PermissionKeys.All.Contains(permissionKey))
            throw new BusinessRuleException("Permission inconnue.");

        var role = await _db.Roles.Include(r => r.RolePermissions)
            .FirstOrDefaultAsync(r => r.Id == roleId && r.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Rôle introuvable.");

        if (role.Id == RoleIds.SuperAdmin && permissionKey == PermissionKeys.RolesManage)
            throw new BusinessRuleException("Impossible de retirer roles.manage au Super Administrateur.");

        var existing = role.RolePermissions.FirstOrDefault(p => p.PermissionKey == permissionKey);
        if (existing is not null)
            role.RolePermissions.Remove(existing);
        else
            role.RolePermissions.Add(new RolePermission { RoleId = role.Id, PermissionKey = permissionKey });

        _audit.Record(orgId, "ROLE_PERMISSION_TOGGLED", "Role", role.Id,
            $"Permission {permissionKey} {(existing is null ? "ajoutée" : "retirée")} sur {role.Id}.");
        await _db.SaveChangesAsync(ct);
    }
}
