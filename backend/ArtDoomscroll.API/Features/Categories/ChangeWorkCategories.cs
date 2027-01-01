using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Categories.LibraryCategories;

namespace ArtDoomscroll.API.Features.Categories;

// Adds a category to works of my library, or takes it off them (one work in the panel, many on the site). Add by id, or
// by name: an existing category with that name, else a new one of my own. The change is for the whole merged work and
// stays: tags do not bring back what was taken off. Ids not in my library are skipped.
public static class ChangeWorkCategories
{
    public const int MaxIds = 500;
    public const int MaxNameLength = 60;

    public record Request(Guid[]? WorkIds, Guid? CategoryId = null, string? Name = null, bool Remove = false);
    public record Response(CategoryDto Category, int Updated);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/works/categories", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var ids = req.WorkIds?.Distinct().ToArray() ?? [];
        var name = CleanName(req.Name);
        var errors = new Dictionary<string, string[]>();
        if (ids.Length == 0) errors["workIds"] = ["Choose at least one work"];
        if (ids.Length > MaxIds) errors["workIds"] = [$"At most {MaxIds} works at once"];
        if (req.CategoryId is null && name is null) errors["categoryId"] = ["Give a category, or a name"];
        if (req.CategoryId is null && req.Remove) errors["categoryId"] = ["Required field"];
        if (name?.Length > MaxNameLength) errors["name"] = [$"At most {MaxNameLength} characters"];
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        var userId = currentUser.UserId;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var members = await db.UserWorks
            .Where(uw => uw.UserId == userId && db.UserWorks
                .Where(x => x.UserId == userId && ids.Contains(x.WorkId))
                .Select(x => x.GroupId ?? x.WorkId)
                .Contains(uw.GroupId ?? uw.WorkId))
            .Select(uw => new { uw.WorkId, Key = uw.GroupId ?? uw.WorkId })
            .ToListAsync(ct);
        if (members.Count == 0)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Work not found",
                detail: "None of the works is in your library.");
        }

        var category = req.CategoryId is { } id
            ? await db.Categories.AsNoTracking().FirstOrDefaultAsync(c => c.Id == id && (c.UserId == null || c.UserId == userId), ct)
            : await FindOrCreateAsync(db, userId, name!, ct);
        if (category is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Category not found");
        }

        var workIds = members.Select(m => m.WorkId).ToList();
        await db.UserWorkCategories
            .Where(c => c.UserId == userId && c.CategoryId == category.Id && workIds.Contains(c.WorkId))
            .ExecuteDeleteAsync(ct);
        // Tags never give one of my own: taking it off needs no mark.
        if (!req.Remove || category.Kind != CategoryKind.Own)
        {
            db.UserWorkCategories.AddRange(workIds.Select(workId => new UserWorkCategory
            {
                UserId = userId, WorkId = workId, CategoryId = category.Id, Removed = req.Remove,
            }));
            await db.SaveChangesAsync(ct);
        }
        await transaction.CommitAsync(ct);
        return Results.Ok(new Response(new CategoryDto(category.Id, category.Name, category.Kind), members.Select(m => m.Key).Distinct().Count()));
    }

    internal static string? CleanName(string? name) =>
        string.IsNullOrWhiteSpace(name) ? null : string.Join(' ', name.Replace("\0", "").Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    // Mine with that name, then a shared one (a character before a series), whatever the case; else a new one of mine.
    internal static async Task<Category> FindOrCreateAsync(AppDoomscrollDbContext db, Guid userId, string name, CancellationToken ct)
    {
        var lower = name.ToLower();
        var found = await Ordered(db.Categories.AsNoTracking()
            .Where(c => (c.UserId == null || c.UserId == userId) && c.Name.ToLower() == lower)).FirstOrDefaultAsync(ct);
        if (found is not null) return found;

        var category = new Category { Kind = CategoryKind.Own, Name = name, UserId = userId };
        // Two tabs at once: the other one's.
        await db.Database.ExecuteSqlAsync($"""
            INSERT INTO "Categories" ("Id", "Kind", "Name", "UserId") VALUES ({category.Id}, 'Own', {name}, {userId})
            ON CONFLICT DO NOTHING
            """, ct);
        return await db.Categories.AsNoTracking().FirstAsync(c => c.UserId == userId && c.Name == name, ct);
    }
}
