using Ayo.Application.Abstractions;
using Ayo.Domain.Entities;
using Ayo.Domain.Permissions;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Persistence.Seeding;

public static class DatabaseSeeder
{
    public const string DefaultDemoPassword = "demo-enterprise-2026";
    public const string DemoOrgId = "org-vespera";

    public static async Task SeedAsync(
        AppDbContext db,
        IPasswordHasher passwordHasher,
        IQrTokenService qrTokenService,
        CancellationToken ct = default)
    {
        if (await db.Organizations.AnyAsync(ct))
            return;

        var now = DateTimeOffset.Parse("2026-11-15T10:48:00Z");

        db.Organizations.Add(new Organization
        {
            Id = DemoOrgId,
            Name = "Vespera Industries Group",
            Slug = "vespera-corp",
            Industry = "Industrial & Enterprise Tech",
            Country = "France",
            CreatedAt = now
        });

        db.CompanySettings.Add(new CompanySettings
        {
            OrganizationId = DemoOrgId,
            Name = "Vespera Industries Group",
            LegalName = "Vespera Industries SAS",
            Address = "18 Esplanade Charles de Gaulle, 92000 Paris La Défense",
            Country = "France",
            ContactEmail = "reception-hq@vespera-demo.example",
            ContactPhone = "+33 1 40 90 12 00",
            DefaultLanguage = "fr",
            DefaultTimezone = "Europe/Paris",
            DateFormat = "DD/MM/YYYY",
            RequireVisitorEmail = false,
            RequireVisitorPhone = true,
            RequireVisitorCompany = false,
            RequireDocumentRef = false
        });

        db.PrivacySettings.Add(new PrivacySettings
        {
            OrganizationId = DemoOrgId,
            RetentionDays = 90,
            MaskDocumentReferences = true,
            ShowVisitorDirectoryToAllHosts = true,
            RequireExplicitGdprConsent = true,
            PolicySummary = "Politique de confidentialité Vespera : conservation 90 jours, masquage des références documentaires et consentement RGPD explicite."
        });

        // Roles
        var roles = BuildDefaultRoles(DemoOrgId);
        db.Roles.AddRange(roles);

        // Sites
        var sites = new[]
        {
            new Site { Id = "site-paris", OrganizationId = DemoOrgId, Name = "Paris La Défense HQ", Code = "PAR-HQ", Address = "18 Esplanade Charles de Gaulle", City = "Paris", Country = "France", Timezone = "Europe/Paris", DefaultLanguage = "fr", Currency = "EUR", OpeningHours = "07:30 - 20:00", MainReceptionName = "Atrium Principal", Status = "Active" },
            new Site { Id = "site-lyon", OrganizationId = DemoOrgId, Name = "Lyon Industriel", Code = "LYO-IND", Address = "42 Avenue Tony Garnier", City = "Lyon", Country = "France", Timezone = "Europe/Paris", DefaultLanguage = "fr", Currency = "EUR", OpeningHours = "06:30 - 21:00", MainReceptionName = "Accueil Nord", Status = "Active" },
            new Site { Id = "site-london", OrganizationId = DemoOrgId, Name = "London Docklands Hub", Code = "LON-HUB", Address = "25 Canada Square", City = "London", Country = "United Kingdom", Timezone = "Europe/London", DefaultLanguage = "en", Currency = "GBP", OpeningHours = "08:00 - 19:00", MainReceptionName = "Main Lobby", Status = "Active" },
            new Site { Id = "site-rotterdam", OrganizationId = DemoOrgId, Name = "Rotterdam Logistics Port", Code = "RTM-LOG", Address = "Wilhelminakade 179", City = "Rotterdam", Country = "Netherlands", Timezone = "Europe/Amsterdam", DefaultLanguage = "en", Currency = "EUR", OpeningHours = "06:00 - 22:00", MainReceptionName = "Gate A Reception", Status = "Active" }
        };
        db.Sites.AddRange(sites);

        db.Buildings.AddRange(
            new Building { Id = "bld-par-a", OrganizationId = DemoOrgId, SiteId = "site-paris", Name = "Tour A — Siège", Code = "PAR-A", InternalAddress = "Accès Esplanade" },
            new Building { Id = "bld-lyo-1", OrganizationId = DemoOrgId, SiteId = "site-lyon", Name = "Hall Production 1", Code = "LYO-H1", InternalAddress = "Porte Nord" },
            new Building { Id = "bld-lon-1", OrganizationId = DemoOrgId, SiteId = "site-london", Name = "Canary Wharf Suite", Code = "LON-S1", InternalAddress = "Level 14" },
            new Building { Id = "bld-rtm-1", OrganizationId = DemoOrgId, SiteId = "site-rotterdam", Name = "Terminal Contrôle", Code = "RTM-T1", InternalAddress = "Dock 4" }
        );

        db.Floors.AddRange(
            new Floor { Id = "flr-par-0", OrganizationId = DemoOrgId, BuildingId = "bld-par-a", Name = "Rez-de-chaussée Atrium", Code = "RDC", LevelNumber = 0 },
            new Floor { Id = "flr-par-4", OrganizationId = DemoOrgId, BuildingId = "bld-par-a", Name = "4e Étage Direction & IT", Code = "R+4", LevelNumber = 4 },
            new Floor { Id = "flr-lyo-0", OrganizationId = DemoOrgId, BuildingId = "bld-lyo-1", Name = "Sol Usine", Code = "RDC", LevelNumber = 0 },
            new Floor { Id = "flr-lon-14", OrganizationId = DemoOrgId, BuildingId = "bld-lon-1", Name = "Floor 14", Code = "F14", LevelNumber = 14 }
        );

        db.Zones.AddRange(
            new Zone { Id = "zon-par-lobby", OrganizationId = DemoOrgId, FloorId = "flr-par-0", Name = "Atrium & Salles Clients", Code = "Z-ATRIUM", AccessLevel = "Public", AllowedVisitorTypeIds = ["vt-client", "vt-candidate", "vt-vip"], Capacity = 80, RulesSummary = "Accompagnement optionnel" },
            new Zone { Id = "zon-par-it", OrganizationId = DemoOrgId, FloorId = "flr-par-4", Name = "Plateau IT & Datacenter", Code = "Z-IT", AccessLevel = "Restricted", AllowedVisitorTypeIds = ["vt-contractor", "vt-auditor"], Capacity = 25, RulesSummary = "Badge & escorte obligatoires" },
            new Zone { Id = "zon-lyo-prod", OrganizationId = DemoOrgId, FloorId = "flr-lyo-0", Name = "Ligne Assemblage A", Code = "Z-PROD-A", AccessLevel = "High Security", AllowedVisitorTypeIds = ["vt-contractor", "vt-auditor"], Capacity = 30, RulesSummary = "EPI & briefing sécurité obligatoires" },
            new Zone { Id = "zon-lon-exec", OrganizationId = DemoOrgId, FloorId = "flr-lon-14", Name = "Executive Briefing Room", Code = "Z-EXEC", AccessLevel = "Standard", AllowedVisitorTypeIds = ["vt-client", "vt-vip"], Capacity = 20, RulesSummary = "Accès sur invitation" }
        );

        db.ReceptionDesks.AddRange(
            new ReceptionDesk { Id = "desk-par-1", OrganizationId = DemoOrgId, SiteId = "site-paris", BuildingId = "bld-par-a", Name = "Comptoir Atrium", Code = "DESK-PAR-01", Status = "Open", ActiveReceptionistName = "Marc Delacroix" },
            new ReceptionDesk { Id = "desk-lyo-1", OrganizationId = DemoOrgId, SiteId = "site-lyon", BuildingId = "bld-lyo-1", Name = "Poste Accueil Nord", Code = "DESK-LYO-01", Status = "Open", ActiveReceptionistName = "Accueil Lyon" }
        );

        db.Departments.AddRange(
            new Department { Id = "dept-dir", OrganizationId = DemoOrgId, Name = "Direction & Opérations", NameEn = "Operations & Executive", Code = "DIR", SiteId = "site-paris" },
            new Department { Id = "dept-adm", OrganizationId = DemoOrgId, Name = "Accueil & Services Généraux", NameEn = "Front Desk & Facilities", Code = "ADM", SiteId = "site-paris" },
            new Department { Id = "dept-sec", OrganizationId = DemoOrgId, Name = "Sécurité & Sûreté", NameEn = "Physical Security", Code = "SEC", SiteId = "site-paris" },
            new Department { Id = "dept-it", OrganizationId = DemoOrgId, Name = "Systèmes d'Information", NameEn = "Information Technology", Code = "IT", SiteId = "site-paris" },
            new Department { Id = "dept-prod", OrganizationId = DemoOrgId, Name = "Production Industrielle", NameEn = "Industrial Production", Code = "PROD", SiteId = "site-lyon" }
        );

        db.Employees.AddRange(
            new Employee { Id = "emp-1", OrganizationId = DemoOrgId, FirstName = "Camille", LastName = "Laurent", Email = "camille.laurent@vespera-demo.example", Phone = "+33 1 40 90 12 01", DepartmentId = "dept-dir", RoleTitle = "Directrice Opérations", SiteId = "site-paris", Status = "Active", Availability = "Available", IsHost = true },
            new Employee { Id = "emp-2", OrganizationId = DemoOrgId, FirstName = "Thomas", LastName = "Morel", Email = "thomas.morel@vespera-demo.example", Phone = "+33 1 40 90 12 04", DepartmentId = "dept-it", RoleTitle = "Architecte Plateforme IT", SiteId = "site-paris", Status = "Active", Availability = "Available", IsHost = true },
            new Employee { Id = "emp-3", OrganizationId = DemoOrgId, FirstName = "Claire", LastName = "Huet", Email = "claire.huet@vespera-demo.example", Phone = "+33 4 72 10 22 10", DepartmentId = "dept-prod", RoleTitle = "Directrice Site Lyon", SiteId = "site-lyon", Status = "Active", Availability = "In Meeting", IsHost = true },
            new Employee { Id = "emp-4", OrganizationId = DemoOrgId, FirstName = "Oliver", LastName = "Grant", Email = "oliver.grant@vespera-demo.example", Phone = "+44 20 7946 0101", DepartmentId = "dept-dir", RoleTitle = "UK Regional Director", SiteId = "site-london", Status = "Active", Availability = "Available", IsHost = true }
        );

        var demoHash = passwordHasher.Hash(DefaultDemoPassword);
        var users = new[]
        {
            CreateUser("usr-1", "Camille", "Laurent", "camille.laurent@vespera-demo.example", RoleIds.SuperAdmin, true, [], "dept-dir", "CL", "Directrice Opérations & Sécurité", demoHash, now),
            CreateUser("usr-2", "Marc", "Delacroix", "marc.delacroix@vespera-demo.example", RoleIds.Receptionist, false, ["site-paris", "site-lyon"], "dept-adm", "MD", "Responsable Accueil Paris", demoHash, now),
            CreateUser("usr-3", "Nadia", "Benali", "nadia.benali@vespera-demo.example", RoleIds.SecurityOfficer, false, ["site-paris", "site-lyon", "site-rotterdam"], "dept-sec", "NB", "Chef de Poste Sécurité", demoHash, now),
            CreateUser("usr-4", "Thomas", "Morel", "thomas.morel@vespera-demo.example", RoleIds.EmployeeHost, false, ["site-paris"], "dept-it", "TM", "Architecte Plateforme IT", demoHash, now),
            CreateUser("usr-5", "Claire", "Huet", "claire.huet@vespera-demo.example", RoleIds.SiteManager, false, ["site-lyon"], "dept-prod", "CH", "Directrice Site Industriel Lyon", demoHash, now),
            CreateUser("usr-6", "Henri", "Vidal", "henri.vidal@vespera-demo.example", RoleIds.Auditor, true, [], "dept-sec", "HV", "Auditeur Conformité", demoHash, now)
        };
        db.Users.AddRange(users);

        foreach (var u in users)
        {
            db.NotificationPreferences.Add(new NotificationPreferences
            {
                UserId = u.Id,
                OrganizationId = DemoOrgId
            });
        }

        db.BadgeTemplates.AddRange(
            new BadgeTemplate { Id = "bt-std", OrganizationId = DemoOrgId, Name = "Standard Visiteur", Category = "Standard", AccentColor = "#4338CA", ShowCompany = true, ShowHost = true, ShowZone = true, ShowQrCode = true, Format = "CR80" },
            new BadgeTemplate { Id = "bt-cnt", OrganizationId = DemoOrgId, Name = "Prestataire / Chantier", Category = "Contractor", AccentColor = "#D97706", ShowCompany = true, ShowHost = true, ShowZone = true, ShowQrCode = true, Format = "CR80" },
            new BadgeTemplate { Id = "bt-vip", OrganizationId = DemoOrgId, Name = "VIP / Direction", Category = "VIP", AccentColor = "#0284C7", ShowCompany = true, ShowHost = true, ShowZone = false, ShowQrCode = true, Format = "A6" }
        );

        db.VisitorTypes.AddRange(
            new VisitorType { Id = "vt-client", OrganizationId = DemoOrgId, Code = "CLIENT", LabelFr = "Client / Partenaire", LabelEn = "Client / Partner", Color = "indigo", RequiresApprovalByDefault = false, RequiresEscort = false, BadgeTemplateId = "bt-std" },
            new VisitorType { Id = "vt-contractor", OrganizationId = DemoOrgId, Code = "CONTRACTOR", LabelFr = "Prestataire Technique", LabelEn = "Technical Contractor", Color = "amber", RequiresApprovalByDefault = true, RequiresEscort = true, BadgeTemplateId = "bt-cnt" },
            new VisitorType { Id = "vt-candidate", OrganizationId = DemoOrgId, Code = "CANDIDATE", LabelFr = "Candidat RH", LabelEn = "Candidate", Color = "emerald", RequiresApprovalByDefault = false, RequiresEscort = false, BadgeTemplateId = "bt-std" },
            new VisitorType { Id = "vt-vip", OrganizationId = DemoOrgId, Code = "VIP", LabelFr = "VIP / Investisseur", LabelEn = "VIP / Executive", Color = "sky", RequiresApprovalByDefault = false, RequiresEscort = true, BadgeTemplateId = "bt-vip" },
            new VisitorType { Id = "vt-auditor", OrganizationId = DemoOrgId, Code = "AUDITOR", LabelFr = "Auditeur / Inspecteur", LabelEn = "Auditor / Inspector", Color = "rose", RequiresApprovalByDefault = true, RequiresEscort = true, BadgeTemplateId = "bt-cnt" }
        );

        db.VisitPurposes.AddRange(
            new VisitPurpose { Id = "pur-meeting", OrganizationId = DemoOrgId, Code = "MEETING", LabelFr = "Réunion métier", LabelEn = "Business Meeting", DefaultDurationMinutes = 60, RequiresComplianceSignature = false },
            new VisitPurpose { Id = "pur-maint", OrganizationId = DemoOrgId, Code = "MAINT", LabelFr = "Maintenance / Intervention", LabelEn = "Maintenance", DefaultDurationMinutes = 180, RequiresComplianceSignature = true },
            new VisitPurpose { Id = "pur-audit", OrganizationId = DemoOrgId, Code = "AUDIT", LabelFr = "Audit Qualité & Sécurité", LabelEn = "QHSE Audit", DefaultDurationMinutes = 240, RequiresComplianceSignature = true },
            new VisitPurpose { Id = "pur-interview", OrganizationId = DemoOrgId, Code = "INTERVIEW", LabelFr = "Entretien de recrutement", LabelEn = "Job Interview", DefaultDurationMinutes = 60, RequiresComplianceSignature = false }
        );

        db.WorkflowConfigs.AddRange(
            new WorkflowConfig { Id = "wf-default", OrganizationId = DemoOrgId, SiteId = "default", RequireApprovalForWalkIn = false, RequireHostApproval = false, RequireManagerApprovalForRestrictedZones = true, AllowSpontaneousCheckIn = true, InvitationValidityDays = 7, MaxVisitDurationMinutes = 480, RequireBadgeForCheckIn = true, RequireComplianceSignature = true, AllowedDefaultZoneIds = ["zon-par-lobby"] },
            new WorkflowConfig { Id = "wf-lyon", OrganizationId = DemoOrgId, SiteId = "site-lyon", RequireApprovalForWalkIn = true, RequireHostApproval = true, RequireManagerApprovalForRestrictedZones = true, AllowSpontaneousCheckIn = false, InvitationValidityDays = 3, MaxVisitDurationMinutes = 480, RequireBadgeForCheckIn = true, RequireComplianceSignature = true, AllowedDefaultZoneIds = ["zon-lyo-prod"] }
        );

        db.Visitors.AddRange(
            new Visitor { Id = "vis-1", OrganizationId = DemoOrgId, FirstName = "Hélène", LastName = "Benoît", Email = "h.benoit@orion-cloud.example", Phone = "06 12 44 55 10", OrganizationName = "Orion Cloud SAS", JobTitle = "VP Partenariats", VisitorTypeId = "vt-client", Status = "Active", PreferredLanguage = "fr", CreatedAt = now.AddDays(-10), UpdatedAt = now.AddDays(-1) },
            new Visitor { Id = "vis-2", OrganizationId = DemoOrgId, FirstName = "Karim", LastName = "Mansouri", Email = "k.mansouri@volt-eng.example", Phone = "06 78 90 11 22", OrganizationName = "Volt Engineering", JobTitle = "Ingénieur CVC", VisitorTypeId = "vt-contractor", Status = "Active", PreferredLanguage = "fr", CreatedAt = now.AddDays(-8), UpdatedAt = now.AddDays(-1) },
            new Visitor { Id = "vis-3", OrganizationId = DemoOrgId, FirstName = "Elena", LastName = "Rostova", Email = "e.rostova@nordic-cap.example", Phone = "07 55 12 88 00", OrganizationName = "Nordic Capital", JobTitle = "Principal", VisitorTypeId = "vt-vip", Status = "Active", PreferredLanguage = "en", CreatedAt = now.AddDays(-5), UpdatedAt = now },
            new Visitor { Id = "vis-7", OrganizationId = DemoOrgId, FirstName = "Lucas", LastName = "Perrot", Email = "l.perrot@external.example", Phone = "06 00 11 22 33", OrganizationName = "Externe Non Autorisé", JobTitle = "Consultant", VisitorTypeId = "vt-contractor", Status = "Restricted", PreferredLanguage = "fr", CreatedAt = now.AddDays(-20), UpdatedAt = now.AddDays(-2) }
        );

        db.AccessRestrictions.Add(new AccessRestriction
        {
            Id = "rst-1",
            OrganizationId = DemoOrgId,
            VisitorId = "vis-7",
            VisitorName = "Lucas Perrot",
            Reason = "Badge non restitué lors d'une précédente intervention et non-respect zone restreinte.",
            StartDate = "2026-10-01",
            Scope = "All Sites",
            Active = true,
            CreatedBy = "Nadia Benali",
            CreatedAt = now.AddDays(-15)
        });

        // Invitations & QR Tokens
        var qr1 = qrTokenService.GenerateQrToken("inv-1", DemoOrgId);
        var qr2 = qrTokenService.GenerateQrToken("inv-2", DemoOrgId);

        db.Invitations.AddRange(
            new Invitation
            {
                Id = "inv-1",
                OrganizationId = DemoOrgId,
                Code = "INV-2026-0412",
                QrTokenHash = qr1.TokenHash,
                QrTokenPreview = "INV-2026-0412",
                QrExpiresAt = now.AddDays(7),
                VisitorId = "vis-1",
                HostEmployeeId = "emp-1",
                SiteId = "site-paris",
                BuildingId = "bld-par-a",
                AllowedZoneIds = ["zon-par-lobby"],
                PurposeId = "pur-meeting",
                ScheduledDate = "2026-11-15",
                ScheduledTime = "14:00",
                DurationMinutes = 90,
                Instructions = "Présentez-vous à l'Atrium Principal avec votre code.",
                RequireCompliance = true,
                RequireSafetyBriefing = false,
                Status = "Prepared",
                CreatedByUserId = "usr-1",
                CreatedAt = now.AddDays(-2),
                UpdatedAt = now.AddDays(-1)
            },
            new Invitation
            {
                Id = "inv-2",
                OrganizationId = DemoOrgId,
                Code = "INV-2026-0413",
                QrTokenHash = qr2.TokenHash,
                QrTokenPreview = "INV-2026-0413",
                QrExpiresAt = now.AddDays(7),
                VisitorId = "vis-2",
                HostEmployeeId = "emp-3",
                SiteId = "site-lyon",
                BuildingId = "bld-lyo-1",
                AllowedZoneIds = ["zon-lyo-prod"],
                PurposeId = "pur-maint",
                ScheduledDate = "2026-11-15",
                ScheduledTime = "11:00",
                DurationMinutes = 180,
                Instructions = "Chaussures de sécurité et casque obligatoires.",
                RequireCompliance = true,
                RequireSafetyBriefing = true,
                Status = "Pending Approval",
                CreatedByUserId = "usr-5",
                CreatedAt = now.AddDays(-1),
                UpdatedAt = now.AddDays(-1)
            }
        );

        db.Badges.AddRange(
            new Badge { Id = "bdg-par-01", OrganizationId = DemoOrgId, BadgeNumber = "PAR-V-001", TemplateId = "bt-std", SiteId = "site-paris", Status = "Assigned", AssignedVisitorId = "vis-3", AssignedVisitId = "vst-101", AssignedAt = now.AddMinutes(-45) },
            new Badge { Id = "bdg-par-02", OrganizationId = DemoOrgId, BadgeNumber = "PAR-V-002", TemplateId = "bt-std", SiteId = "site-paris", Status = "Available" },
            new Badge { Id = "bdg-par-03", OrganizationId = DemoOrgId, BadgeNumber = "PAR-C-001", TemplateId = "bt-cnt", SiteId = "site-paris", Status = "Available" },
            new Badge { Id = "bdg-lyo-01", OrganizationId = DemoOrgId, BadgeNumber = "LYO-C-001", TemplateId = "bt-cnt", SiteId = "site-lyon", Status = "Assigned", AssignedVisitorId = "vis-2", AssignedVisitId = "vst-102", AssignedAt = now.AddHours(-3) },
            new Badge { Id = "bdg-lyo-02", OrganizationId = DemoOrgId, BadgeNumber = "LYO-V-002", TemplateId = "bt-std", SiteId = "site-lyon", Status = "Available" }
        );

        db.Visits.AddRange(
            new Visit { Id = "vst-101", OrganizationId = DemoOrgId, Code = "VST-2026-101", VisitorId = "vis-3", HostEmployeeId = "emp-1", SiteId = "site-paris", BuildingId = "bld-par-a", ZoneId = "zon-par-lobby", PurposeId = "pur-meeting", VisitorTypeId = "vt-vip", ScheduledDate = "2026-11-15", ScheduledTime = "10:00", ExpectedDurationMinutes = 120, ActualCheckInAt = now.AddMinutes(-45), Status = "Checked-in", BadgeId = "bdg-par-01", ComplianceAccepted = true, SafetyAccepted = true, Source = "BackOffice", CreatedAt = now.AddDays(-1), UpdatedAt = now.AddMinutes(-45) },
            new Visit { Id = "vst-102", OrganizationId = DemoOrgId, Code = "VST-2026-102", VisitorId = "vis-2", HostEmployeeId = "emp-3", SiteId = "site-lyon", BuildingId = "bld-lyo-1", ZoneId = "zon-lyo-prod", PurposeId = "pur-maint", VisitorTypeId = "vt-contractor", ScheduledDate = "2026-11-15", ScheduledTime = "07:30", ExpectedDurationMinutes = 90, ActualCheckInAt = now.AddHours(-3), Status = "Checked-in", BadgeId = "bdg-lyo-01", ComplianceAccepted = true, SafetyAccepted = true, Source = "WalkIn", CreatedAt = now.AddHours(-3), UpdatedAt = now.AddHours(-3) },
            new Visit { Id = "vst-103", OrganizationId = DemoOrgId, Code = "VST-2026-103", VisitorId = "vis-1", HostEmployeeId = "emp-1", SiteId = "site-paris", BuildingId = "bld-par-a", ZoneId = "zon-par-lobby", PurposeId = "pur-meeting", VisitorTypeId = "vt-client", InvitationId = "inv-1", ScheduledDate = "2026-11-15", ScheduledTime = "14:00", ExpectedDurationMinutes = 90, Status = "Scheduled", ComplianceAccepted = false, SafetyAccepted = false, Source = "Invitation", CreatedAt = now.AddDays(-2), UpdatedAt = now.AddDays(-1) },
            new Visit { Id = "vst-104", OrganizationId = DemoOrgId, Code = "VST-2026-104", VisitorId = "vis-2", HostEmployeeId = "emp-3", SiteId = "site-lyon", BuildingId = "bld-lyo-1", ZoneId = "zon-lyo-prod", PurposeId = "pur-maint", VisitorTypeId = "vt-contractor", InvitationId = "inv-2", ScheduledDate = "2026-11-15", ScheduledTime = "11:00", ExpectedDurationMinutes = 180, Status = "Pending Approval", ComplianceAccepted = false, SafetyAccepted = false, Source = "Invitation", CreatedAt = now.AddDays(-1), UpdatedAt = now.AddDays(-1) }
        );

        db.Approvals.Add(new Approval
        {
            Id = "apr-1",
            OrganizationId = DemoOrgId,
            VisitId = "vst-104",
            InvitationId = "inv-2",
            VisitorId = "vis-2",
            SiteId = "site-lyon",
            RequestedByName = "Claire Huet",
            ApproverEmployeeId = "emp-3",
            Status = "Pending",
            CreatedAt = now.AddDays(-1)
        });

        db.Incidents.Add(new Incident
        {
            Id = "inc-1",
            OrganizationId = DemoOrgId,
            Code = "INC-2026-001",
            Category = "Access Denied",
            Severity = "Medium",
            SiteId = "site-paris",
            ZoneId = "zon-par-it",
            VisitorId = "vis-7",
            Description = "Tentative d'accès en zone restreinte sans escorte.",
            ReportedAt = now.AddDays(-2),
            ReporterName = "Nadia Benali",
            AssigneeName = "Nadia Benali",
            Status = "Under Review",
            History =
            [
                new IncidentHistoryEntry { Id = "inch-1", OrganizationId = DemoOrgId, IncidentId = "inc-1", Timestamp = now.AddDays(-2), Actor = "Nadia Benali", Note = "Incident déclaré au poste sécurité." }
            ]
        });

        db.Notifications.Add(new NotificationItem
        {
            Id = "ntf-1",
            OrganizationId = DemoOrgId,
            Category = "Approvals",
            Title = "Approbation requise",
            Message = "L'invitation INV-2026-0413 pour Karim Mansouri attend votre décision.",
            SiteId = "site-lyon",
            EntityType = "approval",
            EntityId = "apr-1",
            TargetRoute = "/app/approvals",
            Read = false,
            CreatedAt = now.AddHours(-4)
        });

        db.ActivityLogs.Add(new ActivityLog
        {
            Id = "log-seed-1",
            OrganizationId = DemoOrgId,
            Timestamp = now,
            ActorName = "System Seeder",
            ActorRole = "System",
            Action = "SYSTEM_SEED",
            EntityType = "Organization",
            EntityId = DemoOrgId,
            Details = "Jeu de données de démonstration initialisé.",
            Outcome = "Success"
        });

        await db.SaveChangesAsync(ct);
    }

    private static User CreateUser(
        string id, string firstName, string lastName, string email,
        string roleId, bool allSites, string[] allowedSiteIds,
        string deptId, string initials, string title, string passwordHash, DateTimeOffset createdAt)
    {
        return new User
        {
            Id = id,
            OrganizationId = DemoOrgId,
            FirstName = firstName,
            LastName = lastName,
            Email = email,
            PasswordHash = passwordHash,
            RoleId = roleId,
            AllSitesAccess = allSites,
            DepartmentId = deptId,
            Active = true,
            AvatarInitials = initials,
            Title = title,
            CreatedAt = createdAt,
            AllowedSites = allowedSiteIds.Select(s => new UserAllowedSite { UserId = id, SiteId = s }).ToList()
        };
    }

    public static List<Role> BuildDefaultRoles(string organizationId = DemoOrgId)
    {
        Role MakeRole(string id, string name, string nameEn, string desc, string descEn, IEnumerable<string> perms) => new()
        {
            Id = id,
            OrganizationId = organizationId,
            Code = id,
            Name = name,
            NameEn = nameEn,
            Description = desc,
            DescriptionEn = descEn,
            IsSystem = true,
            RolePermissions = perms.Distinct().Select(p => new RolePermission { RoleId = id, PermissionKey = p }).ToList()
        };

        return
        [
            MakeRole(RoleIds.SuperAdmin, "Super Administrateur", "Super Administrator", "Administration globale multi-sites.", "Global multi-site administration.", PermissionKeys.All),
            MakeRole(RoleIds.OrgAdmin, "Administrateur Organisation", "Organization Administrator", "Configuration entreprise et utilisateurs.", "Company configuration and users.", PermissionKeys.All.Where(p => p != PermissionKeys.RolesManage)),
            MakeRole(RoleIds.SiteManager, "Responsable de Site", "Site Manager", "Gestion opérationnelle des sites autorisés.", "Operational management of authorized sites.", [
                PermissionKeys.VisitorsView, PermissionKeys.VisitorsCreate, PermissionKeys.VisitorsUpdate,
                PermissionKeys.VisitsView, PermissionKeys.VisitsCreate, PermissionKeys.VisitsApprove, PermissionKeys.VisitsReject,
                PermissionKeys.VisitsCheckin, PermissionKeys.VisitsCheckout, PermissionKeys.InvitationsCreate, PermissionKeys.InvitationsCancel,
                PermissionKeys.BadgesAssign, PermissionKeys.BadgesManage, PermissionKeys.SitesView, PermissionKeys.SitesManage,
                PermissionKeys.SecurityView, PermissionKeys.IncidentsManage, PermissionKeys.ReportsView, PermissionKeys.ReportsExport
            ]),
            MakeRole(RoleIds.Receptionist, "Réceptionniste", "Receptionist", "Accueil quotidien : check-in, check-out, badges.", "Daily front-desk operations.", [
                PermissionKeys.VisitorsView, PermissionKeys.VisitorsCreate, PermissionKeys.VisitorsUpdate,
                PermissionKeys.VisitsView, PermissionKeys.VisitsCreate, PermissionKeys.VisitsCheckin, PermissionKeys.VisitsCheckout,
                PermissionKeys.InvitationsCreate, PermissionKeys.BadgesAssign, PermissionKeys.SitesView,
                PermissionKeys.SecurityView, PermissionKeys.IncidentsManage
            ]),
            MakeRole(RoleIds.SecurityOfficer, "Agent de Sécurité", "Security Officer", "Contrôle sécurité, restrictions, incidents, appel d'urgence.", "Security controls, restrictions, incidents, roll call.", [
                PermissionKeys.VisitorsView, PermissionKeys.VisitsView, PermissionKeys.SitesView,
                PermissionKeys.BadgesManage, PermissionKeys.SecurityView, PermissionKeys.IncidentsManage,
                PermissionKeys.ReportsView, PermissionKeys.ReportsExport
            ]),
            MakeRole(RoleIds.EmployeeHost, "Employé / Hôte", "Employee / Host", "Création d'invitations et approbation.", "Create invitations and approve requests.", [
                PermissionKeys.VisitorsView, PermissionKeys.VisitsView, PermissionKeys.VisitsApprove,
                PermissionKeys.VisitsReject, PermissionKeys.InvitationsCreate, PermissionKeys.InvitationsCancel, PermissionKeys.SitesView
            ]),
            MakeRole(RoleIds.FacilityManager, "Facility Manager", "Facility Manager", "Gestion des sites, bâtiments, étages et zones.", "Manage sites, buildings, floors, and zones.", [
                PermissionKeys.SitesView, PermissionKeys.SitesManage, PermissionKeys.VisitsView, PermissionKeys.ReportsView
            ]),
            MakeRole(RoleIds.Auditor, "Auditeur (Lecture seule)", "Auditor / Read Only", "Consultation des historiques, journaux et rapports.", "Read-only access to logs and reports.", [
                PermissionKeys.VisitorsView, PermissionKeys.VisitsView, PermissionKeys.SitesView,
                PermissionKeys.SecurityView, PermissionKeys.ReportsView, PermissionKeys.ReportsExport
            ])
        ];
    }
}
