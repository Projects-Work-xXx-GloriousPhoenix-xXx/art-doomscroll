using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Artists;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Duplicates;

// My possible duplicates (docs/duplicates.md): pending pairs put into groups, best first, each item as GET /works (GET
// /artists) shows it: the whole merged work or artist it belongs to. The library is scanned first if it changed.
public static class ListDuplicates
{
    // Two items of the group that look the same, and why.
    public record PairDto(Guid AId, Guid BId, double Score, string Reason);
    public record WorkGroup(List<ListWorks.WorkDto> Items, List<PairDto> Pairs);
    public record ArtistGroup(List<ListArtists.ArtistDto> Items, List<PairDto> Pairs);
    public record Response(List<WorkGroup> Works, List<ArtistGroup> Artists);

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

        var workGroups = DuplicateGroups.Of(
                [.. pending.Where(p => p.Row.Kind == MergeKind.Work && works.ContainsKey(p.AGroup) && works.ContainsKey(p.BGroup))],
                p => (p.AGroup, p.BGroup))
            .Select(g => new WorkGroup([.. Members(g).Select(id => works[id])], Pairs(g)))
            .ToList();
        var artistGroups = DuplicateGroups.Of(
                [.. pending.Where(p => p.Row.Kind == MergeKind.Artist && artists.ContainsKey(p.AGroup) && artists.ContainsKey(p.BGroup))],
                p => (p.AGroup, p.BGroup))
            .Select(g => new ArtistGroup([.. Members(g).Select(id => artists[id])], Pairs(g)))
            .ToList();
        return Results.Ok(new Response(workGroups, artistGroups));
    }

    private static IEnumerable<Guid> Members(List<DuplicateScanner.Suggestion> group) =>
        group.SelectMany(p => new[] { p.AGroup, p.BGroup }).Distinct();

    private static List<PairDto> Pairs(List<DuplicateScanner.Suggestion> group) =>
        [.. group.Select(p => new PairDto(p.AGroup, p.BGroup, p.Row.Score, p.Row.Reason))];
}
