using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Categories.LibraryCategories;

namespace ArtDoomscroll.API.Features.Categories;

// The categories of my works with how many works each has, the most first, as GET /works counts them with the same
// filters (the extension: the queue of one platform). My own ones are listed even without works. Uncategorized: works
// with none.
public static class ListCategories
{
    public record Item(Guid Id, string Name, CategoryKind Kind, int Works);
    public record Response(int Total, int Uncategorized, List<Item> Categories);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/categories", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct,
        WorkStatus? status = null, Platform? platform = null, MediaType? mediaType = null)
    {
        var userId = currentUser.UserId;
        var keys = ListWorks.Filter(db, userId, status, platform, null, mediaType).Select(uw => uw.GroupId ?? uw.WorkId).Distinct();
        var total = await keys.CountAsync(ct);
        var entries = Entries(db, userId).Where(e => keys.Contains(e.Key));
        var counts = await entries.GroupBy(e => e.CategoryId)
            .Select(g => new { g.Key, Works = g.Count() })
            .ToDictionaryAsync(g => g.Key, g => g.Works, ct);
        var sorted = await entries.Select(e => e.Key).Distinct().CountAsync(ct);

        var ids = counts.Keys.ToList();
        var categories = await db.Categories.AsNoTracking()
            .Where(c => c.UserId == userId || ids.Contains(c.Id))
            .Select(c => new { c.Id, c.Name, c.Kind })
            .ToListAsync(ct);
        return Results.Ok(new Response(total, total - sorted, categories
            .Select(c => new Item(c.Id, c.Name, c.Kind, counts.GetValueOrDefault(c.Id)))
            .OrderByDescending(c => c.Works).ThenBy(c => c.Name, StringComparer.OrdinalIgnoreCase)
            .ToList()));
    }
}
