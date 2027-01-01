using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Categories.LibraryCategories;

namespace ArtDoomscroll.API.Features.Categories;

// For the "Add" field: categories whose name has the text in it, mine first, then the ones that start with it.
public static class SuggestCategories
{
    private const int Limit = 10;

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/categories/suggest", Handle);
    private static async Task<IResult> Handle(string? search, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        if (SqlLike.ContainsPatterns([search ?? ""]) is not [var pattern]) return Results.Ok(Array.Empty<CategoryDto>());
        var userId = currentUser.UserId;
        var start = pattern[1..];
        return Results.Ok(await db.Categories.AsNoTracking()
            .Where(c => (c.UserId == null || c.UserId == userId) && EF.Functions.ILike(c.Name, pattern))
            .OrderBy(c => c.Kind == CategoryKind.Own ? 0 : 1)
            .ThenBy(c => EF.Functions.ILike(c.Name, start) ? 0 : 1)
            .ThenBy(c => c.Name.Length)
            .ThenBy(c => c.Name)
            .Take(Limit)
            .Select(c => new CategoryDto(c.Id, c.Name, c.Kind))
            .ToListAsync(ct));
    }
}
