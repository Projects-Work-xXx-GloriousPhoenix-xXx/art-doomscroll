using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;

namespace ArtDoomscroll.API.Features.Duplicates;

// How many possible duplicates wait for an answer: the site's top bar shows the link only while there are some.
public static class CountDuplicates
{
    public record Response(int Count);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/duplicates/count", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var pending = await DuplicateScanner.PendingAsync(db, currentUser.UserId, ct);
        return Results.Ok(new Response(pending.Count));
    }
}
