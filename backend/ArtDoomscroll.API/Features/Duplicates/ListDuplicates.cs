using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Artists;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Duplicates;

// My possible duplicates (docs/duplicates.md): pending pairs, best first, each side as GET /works (GET /artists)
// shows it: the whole merged work or artist it belongs to. The library is scanned first if it changed.
public static class ListDuplicates
{
    public record WorkPair(Guid Id, double Score, string Reason, ListWorks.WorkDto A, ListWorks.WorkDto B);
    public record ArtistPair(Guid Id, double Score, string Reason, ListArtists.ArtistDto A, ListArtists.ArtistDto B);
    public record Response(List<WorkPair> Works, List<ArtistPair> Artists);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/duplicates", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var pending = await DuplicateScanner.PendingAsync(db, userId, ct);

        var workKeys = pending.Where(p => p.Row.Kind == MergeKind.Work).SelectMany(p => new[] { p.AGroup, p.BGroup })
            .Distinct().ToList();
        var works = (await ListWorks.Project(
                db.UserWorks.AsNoTracking().Where(m => m.UserId == userId && workKeys.Contains(m.WorkId)), db, userId)
            .ToListAsync(ct)).ToDictionary(w => w.Id);

        var artistKeys = pending.Where(p => p.Row.Kind == MergeKind.Artist).SelectMany(p => new[] { p.AGroup, p.BGroup })
            .Distinct().ToList();
        var artists = (await ListArtists.Project(
                db.UserArtists.AsNoTracking().Where(m => m.UserId == userId && artistKeys.Contains(m.ArtistId)), db, userId)
            .ToListAsync(ct)).ToDictionary(a => a.Id);

        var workPairs = pending
            .Where(p => p.Row.Kind == MergeKind.Work && works.ContainsKey(p.AGroup) && works.ContainsKey(p.BGroup))
            .Select(p => new WorkPair(p.Row.Id, p.Row.Score, p.Row.Reason, works[p.AGroup], works[p.BGroup]))
            .ToList();
        var artistPairs = pending
            .Where(p => p.Row.Kind == MergeKind.Artist && artists.ContainsKey(p.AGroup) && artists.ContainsKey(p.BGroup))
            .Select(p => new ArtistPair(p.Row.Id, p.Row.Score, p.Row.Reason, artists[p.AGroup], artists[p.BGroup]))
            .ToList();
        return Results.Ok(new Response(workPairs, artistPairs));
    }
}
