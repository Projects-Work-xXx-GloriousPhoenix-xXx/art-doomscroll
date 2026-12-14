using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Clear library: how many entries each status would remove from the chosen platforms
// (?platforms=Pixiv&platforms=X; none: all), counted as ClearLibrary removes them: every entry, the sources of a
// merged work one by one.
public static class CountClearLibrary
{
    public record Response(Dictionary<WorkStatus, int> Works, Dictionary<ArtistStatus, int> Artists);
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

        return Results.Ok(new Response(
            Enum.GetValues<WorkStatus>().ToDictionary(s => s, s => works.FirstOrDefault(w => w.Status == s)?.Count ?? 0),
            Enum.GetValues<ArtistStatus>().ToDictionary(s => s, s => artists.FirstOrDefault(a => a.Status == s)?.Count ?? 0)));
    }
}
