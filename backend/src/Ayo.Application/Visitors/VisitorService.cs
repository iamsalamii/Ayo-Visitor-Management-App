using Ayo.Application.Abstractions;
using Ayo.Application.Common;
using Ayo.Domain.Common;
using Ayo.Domain.Entities;
using FluentValidation;
using Microsoft.EntityFrameworkCore;

namespace Ayo.Application.Visitors;

public sealed record CreateVisitorRequest(
    string FirstName,
    string LastName,
    string Email,
    string PhoneCountryCode,
    string Phone,
    string Organization,
    string JobTitle,
    string VisitorTypeId,
    string? DocumentType,
    string? DocumentRef,
    string PreferredLanguage,
    string? InitialNote);

public sealed record UpdateVisitorRequest(
    string? FirstName,
    string? LastName,
    string? Email,
    string? PhoneCountryCode,
    string? Phone,
    string? Organization,
    string? JobTitle,
    string? VisitorTypeId,
    string? DocumentType,
    string? DocumentRef,
    string? PreferredLanguage);

public sealed record AddVisitorNoteRequest(string Content);

public sealed record VisitorDto(
    string Id,
    string FirstName,
    string LastName,
    string Email,
    string PhoneCountryCode,
    string Phone,
    string Organization,
    string JobTitle,
    string VisitorTypeId,
    string? DocumentType,
    string? DocumentRef,
    string Status,
    string PreferredLanguage,
    IReadOnlyList<VisitorNoteDto> Notes,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt);

public sealed record VisitorNoteDto(string Id, string AuthorName, DateTimeOffset CreatedAt, string Content);

public sealed class CreateVisitorValidator : AbstractValidator<CreateVisitorRequest>
{
    public CreateVisitorValidator()
    {
        RuleFor(x => x.FirstName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.LastName).NotEmpty().MaximumLength(100);
        RuleFor(x => x.Email).EmailAddress().When(x => !string.IsNullOrWhiteSpace(x.Email));
        RuleFor(x => x.Phone).MaximumLength(40);
        RuleFor(x => x.Organization).MaximumLength(200);
        RuleFor(x => x.VisitorTypeId).NotEmpty();
    }
}

public sealed class VisitorService
{
    private readonly IAppDbContext _db;
    private readonly ITenantContext _tenant;
    private readonly IAuditService _audit;
    private readonly IClock _clock;

    public VisitorService(IAppDbContext db, ITenantContext tenant, IAuditService audit, IClock clock)
    {
        _db = db;
        _tenant = tenant;
        _audit = audit;
        _clock = clock;
    }

    public async Task<PagedResult<VisitorDto>> ListAsync(
        string? q, string? status, string? visitorTypeId, int page, int pageSize, CancellationToken ct)
    {
        var (p, ps) = PaginationHelper.Normalize(page, pageSize);
        var privacy = await _db.PrivacySettings.AsNoTracking().FirstOrDefaultAsync(ct);
        var maskDocs = privacy?.MaskDocumentReferences ?? true;

        var query = _db.Visitors.AsNoTracking().Include(v => v.Notes).AsQueryable();

        if (!string.IsNullOrWhiteSpace(status))
            query = query.Where(v => v.Status == status);
        if (!string.IsNullOrWhiteSpace(visitorTypeId))
            query = query.Where(v => v.VisitorTypeId == visitorTypeId);
        if (!string.IsNullOrWhiteSpace(q))
        {
            var term = q.Trim().ToLower();
            query = query.Where(v =>
                v.FirstName.ToLower().Contains(term) ||
                v.LastName.ToLower().Contains(term) ||
                v.Email.ToLower().Contains(term) ||
                v.OrganizationName.ToLower().Contains(term));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(v => v.UpdatedAt)
            .Skip((p - 1) * ps)
            .Take(ps)
            .ToListAsync(ct);

        return new PagedResult<VisitorDto>(items.Select(v => ToDto(v, maskDocs)).ToList(), p, ps, total);
    }

    public async Task<VisitorDto> GetByIdAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var privacy = await _db.PrivacySettings.AsNoTracking().FirstOrDefaultAsync(p => p.OrganizationId == orgId, ct);
        var v = await _db.Visitors.AsNoTracking().Include(x => x.Notes)
            .FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");
        return ToDto(v, privacy?.MaskDocumentReferences ?? true);
    }

    public async Task<VisitorDto> CreateAsync(CreateVisitorRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var vtExists = await _db.VisitorTypes.AnyAsync(t => t.Id == req.VisitorTypeId, ct);
        if (!vtExists) throw new BusinessRuleException("Type de visiteur invalide.");

        if (!string.IsNullOrWhiteSpace(req.Email))
        {
            var emailLower = req.Email.Trim().ToLowerInvariant();
            var dup = await _db.Visitors.AnyAsync(v => v.Email.ToLower() == emailLower && v.Status != "Archived", ct);
            if (dup) throw new ConflictException("Un visiteur actif avec cet e-mail existe déjà.");
        }

        var now = _clock.UtcNow;
        var visitor = new Visitor
        {
            Id = $"vis-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            FirstName = req.FirstName.Trim(),
            LastName = req.LastName.Trim(),
            Email = req.Email?.Trim() ?? string.Empty,
            PhoneCountryCode = string.IsNullOrWhiteSpace(req.PhoneCountryCode) ? "+33" : req.PhoneCountryCode.Trim(),
            Phone = req.Phone?.Trim() ?? string.Empty,
            OrganizationName = req.Organization?.Trim() ?? string.Empty,
            JobTitle = req.JobTitle?.Trim() ?? string.Empty,
            VisitorTypeId = req.VisitorTypeId,
            DocumentType = req.DocumentType,
            DocumentRef = req.DocumentRef,
            Status = "Active",
            PreferredLanguage = req.PreferredLanguage == "en" ? "en" : "fr",
            CreatedAt = now,
            UpdatedAt = now
        };

        if (!string.IsNullOrWhiteSpace(req.InitialNote))
        {
            visitor.Notes.Add(new VisitorNote
            {
                Id = $"vnote-{Guid.NewGuid():N}"[..16],
                OrganizationId = orgId,
                VisitorId = visitor.Id,
                AuthorUserId = _tenant.UserId,
                AuthorName = _tenant.ActorName ?? "System",
                Content = req.InitialNote.Trim(),
                CreatedAt = now
            });
        }

        _db.Visitors.Add(visitor);
        _audit.Record(orgId, "VISITOR_CREATED", "Visitor", visitor.Id,
            $"Création du visiteur {visitor.FirstName} {visitor.LastName}");
        await _db.SaveChangesAsync(ct);

        return ToDto(visitor, false);
    }

    public async Task<VisitorDto> UpdateAsync(string id, UpdateVisitorRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var v = await _db.Visitors.Include(x => x.Notes)
            .FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");

        if (req.FirstName is not null) v.FirstName = req.FirstName.Trim();
        if (req.LastName is not null) v.LastName = req.LastName.Trim();
        if (req.Email is not null) v.Email = req.Email.Trim();
        if (req.PhoneCountryCode is not null) v.PhoneCountryCode = req.PhoneCountryCode.Trim();
        if (req.Phone is not null) v.Phone = req.Phone.Trim();
        if (req.Organization is not null) v.OrganizationName = req.Organization.Trim();
        if (req.JobTitle is not null) v.JobTitle = req.JobTitle.Trim();
        if (req.VisitorTypeId is not null) v.VisitorTypeId = req.VisitorTypeId;
        if (req.DocumentType is not null) v.DocumentType = req.DocumentType;
        if (req.DocumentRef is not null) v.DocumentRef = req.DocumentRef;
        if (req.PreferredLanguage is not null) v.PreferredLanguage = req.PreferredLanguage == "en" ? "en" : "fr";
        v.UpdatedAt = _clock.UtcNow;

        _audit.Record(orgId, "VISITOR_UPDATED", "Visitor", v.Id, $"Mise à jour fiche visiteur {v.FirstName} {v.LastName}");
        await _db.SaveChangesAsync(ct);

        return ToDto(v, false);
    }

    public async Task ArchiveAsync(string id, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var v = await _db.Visitors.FirstOrDefaultAsync(x => x.Id == id && x.OrganizationId == orgId, ct)
            ?? throw new NotFoundException("Visiteur introuvable.");

        var hasActiveVisit = await _db.Visits.AnyAsync(x => x.VisitorId == id && x.Status == "Checked-in", ct);
        if (hasActiveVisit)
            throw new ConflictException("Impossible d'archiver un visiteur actuellement présent sur site.");

        v.Status = "Archived";
        v.UpdatedAt = _clock.UtcNow;
        _audit.Record(orgId, "VISITOR_ARCHIVED", "Visitor", v.Id, $"Archivage visiteur {v.FirstName} {v.LastName}");
        await _db.SaveChangesAsync(ct);
    }

    public async Task<VisitorNoteDto> AddNoteAsync(string visitorId, AddVisitorNoteRequest req, CancellationToken ct)
    {
        var orgId = _tenant.OrganizationId ?? throw new UnauthorizedDomainException("Tenant requis.");
        var exists = await _db.Visitors.AnyAsync(x => x.Id == visitorId, ct);
        if (!exists) throw new NotFoundException("Visiteur introuvable.");

        var note = new VisitorNote
        {
            Id = $"vnote-{Guid.NewGuid():N}"[..16],
            OrganizationId = orgId,
            VisitorId = visitorId,
            AuthorUserId = _tenant.UserId,
            AuthorName = _tenant.ActorName ?? "System",
            Content = req.Content.Trim(),
            CreatedAt = _clock.UtcNow
        };
        _db.VisitorNotes.Add(note);
        _audit.Record(orgId, "VISITOR_NOTE_ADDED", "Visitor", visitorId, "Note ajoutée au dossier visiteur.");
        await _db.SaveChangesAsync(ct);

        return new VisitorNoteDto(note.Id, note.AuthorName, note.CreatedAt, note.Content);
    }

    private static VisitorDto ToDto(Visitor v, bool maskDoc)
    {
        string? docRef = v.DocumentRef;
        if (maskDoc && !string.IsNullOrEmpty(docRef) && docRef.Length > 4)
            docRef = new string('•', docRef.Length - 4) + docRef[^4..];

        return new VisitorDto(
            v.Id, v.FirstName, v.LastName, v.Email, v.PhoneCountryCode, v.Phone,
            v.OrganizationName, v.JobTitle, v.VisitorTypeId, v.DocumentType, docRef,
            v.Status, v.PreferredLanguage,
            v.Notes.OrderByDescending(n => n.CreatedAt).Select(n => new VisitorNoteDto(n.Id, n.AuthorName, n.CreatedAt, n.Content)).ToList(),
            v.CreatedAt, v.UpdatedAt);
    }
}
