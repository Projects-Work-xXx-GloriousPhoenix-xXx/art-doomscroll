using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Clear library: how many entries each status would remove from the chosen platforms
// (?platforms=Pixiv&platforms=X; none: all), counted as ClearLibrary removes them: every entry, the sources of a
// merged work one by one. Platforms: how many of my works and artists are on each platform at all (whatever the
// chosen ones; an artist counts on every platform it has a profile on), so the site can disable an empty one.
public static class CountClearLibrary
{
    public record Response(Dictionary<WorkStatus, int> Works, Dictionary<ArtistStatus, int> Artists,
        Dictionary<Platform, int> Platforms);
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/library/clear/counts", Handle);
    private static async Task<IResult> Handle(Platform[]? platforms, AppDoomscrollDbContext db,
        ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var works = await ClearLibrary.Works(db, userId, platforms)
            .GroupBy(uw => uw.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);
        var artists = await ClearLibrary.Artists(db, userId, platforms)
            .GroupBy(ua => ua.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var workPlatforms = await db.UserWorks
            .Where(uw => uw.UserId == userId)
            .GroupBy(uw => uw.Work.Platform)
            .Select(g => new { Platform = g.Key, Count = g.Count() })
            .ToListAsync(ct);
        var artistPlatforms = await db.UserArtists
            .Where(ua => ua.UserId == userId)
            .SelectMany(ua => ua.Artist.Profiles, (ua, p) => new { ua.ArtistId, p.Platform })
            .Distinct()
            .ToListAsync(ct);

        return Results.Ok(new Response(
            Enum.GetValues<WorkStatus>().ToDictionary(s => s, s => works.FirstOrDefault(w => w.Status == s)?.Count ?? 0),
            Enum.GetValues<ArtistStatus>().ToDictionary(s => s, s => artists.FirstOrDefault(a => a.Status == s)?.Count ?? 0),
            Enum.GetValues<Platform>().ToDictionary(p => p, p =>
                (workPlatforms.FirstOrDefault(w => w.Platform == p)?.Count ?? 0)
                + artistPlatforms.Count(a => a.Platform == p))));
    }
}
