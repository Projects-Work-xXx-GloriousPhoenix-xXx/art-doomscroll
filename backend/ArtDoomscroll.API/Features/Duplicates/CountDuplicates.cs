using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;

namespace ArtDoomscroll.API.Features.Duplicates;

// How many possible duplicates wait for an answer: the site's top bar shows the link only while there are some. With
// the works and artists in them (ids as GET /works and GET /artists give them: a merged one by its main), for the
// "Duplicate?" mark on their tiles.
public static class CountDuplicates
{
    public record Response(int Count, List<Guid> Works, List<Guid> Artists);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/duplicates/count", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var pending = await DuplicateScanner.PendingAsync(db, currentUser.UserId, ct);
        List<Guid> Ids(string kind) => [.. pending.Where(p => p.Row.Kind == kind)
            .SelectMany(p => new[] { p.AGroup, p.BGroup }).Distinct()];
        return Results.Ok(new Response(pending.Count, Ids(MergeKind.Work), Ids(MergeKind.Artist)));
    }
}
