using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Duplicates;

// The evidence behind "2 works in common" on two artists of my library (DuplicateDetector.ArtistsFromWorks counts the
// same way): works I merged that have a copy by each, and works of theirs with the same picture, the closest first.
// Asked for when the user opens it, so GET /me/duplicates stays small.
public static class WorksInCommon
{
    public const int MaxItems = 60;

    public record Side(Guid Id, string? Title, string? ThumbnailUrl, string Url, Platform Platform, MediaType MediaType);
    // A by the first artist, B by the second. Reason: Merged into one, Same picture, Similar picture.
    public record Item(Side A, Side B, string Reason);
    public record Response(List<Item> Items);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/duplicates/works-in-common", Handle);

    // a, b: artists as GET /me/duplicates gives them (a merged artist by its main).
    private static async Task<IResult> Handle(Guid a, Guid b, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var groups = await db.UserArtists.Where(ua => ua.UserId == userId)
            .Select(ua => new { ua.ArtistId, Key = ua.GroupId ?? ua.ArtistId })
            .Where(x => x.Key == a || x.Key == b)
            .ToDictionaryAsync(x => x.ArtistId, x => x.Key, ct);
        if (a == b || !groups.ContainsValue(a) || !groups.ContainsValue(b))
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Artists not found",
                detail: "Give two different artists of your library.");
        }

        var artistIds = groups.Keys.ToList();
        var works = await db.UserWorks.AsNoTracking()
            .Where(uw => uw.UserId == userId && artistIds.Contains(uw.Work.ArtistProfile.ArtistId))
            .Select(uw => new
            {
                Group = uw.GroupId ?? uw.WorkId,
                uw.Work.ArtistProfile.ArtistId,
                Side = new Side(uw.WorkId, uw.Work.Title, uw.Work.ThumbnailUrl, uw.Work.Url, uw.Work.Platform, uw.Work.MediaType),
            })
            .ToListAsync(ct);
        var byA = works.Where(w => groups[w.ArtistId] == a).ToDictionary(w => w.Side.Id);
        var byB = works.Where(w => groups[w.ArtistId] == b).ToDictionary(w => w.Side.Id);

        var items = byA.Values.GroupBy(w => w.Group)
            .Join(byB.Values.GroupBy(w => w.Group), x => x.Key, y => y.Key,
                (x, y) => new Item(x.First().Side, y.First().Side, "Merged into one"))
            .ToList();

        var (idsA, idsB) = (byA.Keys.ToList(), byB.Keys.ToList());
        var matches = await db.ImageMatches.AsNoTracking()
            .Where(m => idsA.Contains(m.AId) && idsB.Contains(m.BId) || idsB.Contains(m.AId) && idsA.Contains(m.BId))
            .OrderBy(m => m.PDistance).ThenBy(m => m.DDistance).ThenBy(m => m.Id)
            .Select(m => new { m.AId, m.BId, m.PDistance })
            .ToListAsync(ct);
        var seen = new HashSet<(Guid, Guid)>();
        foreach (var m in matches)
        {
            var (x, y) = byA.TryGetValue(m.AId, out var first) ? (first, byB[m.BId]) : (byA[m.BId], byB[m.AId]);
            // Merged works can match by several copies: once, by the closest.
            if (x.Group == y.Group || !seen.Add(x.Group.CompareTo(y.Group) < 0 ? (x.Group, y.Group) : (y.Group, x.Group))) continue;
            items.Add(new Item(x.Side, y.Side, DuplicateScanner.PictureReason(m.PDistance)));
        }
        return Results.Ok(new Response(items.Take(MaxItems).ToList()));
    }
}
