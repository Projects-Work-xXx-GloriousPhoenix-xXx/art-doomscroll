using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Unavailable;

// Keep on the Unavailable page: the works stay in my library and are not asked about again (keep: false takes that
// back). Each as a whole merged work; ids not in my library are skipped.
public static class KeepUnavailable
{
    public record Request(Guid[]? WorkIds, bool Keep = true);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/unavailable/keep", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        TimeProvider time, CancellationToken ct)
    {
        var ids = req.WorkIds?.Distinct().ToArray() ?? [];
        if (ids.Length == 0 || ids.Length > UpdateWorkStatuses.MaxIds)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["workIds"] = [$"Choose 1 to {UpdateWorkStatuses.MaxIds} works"],
            });
        }

        var userId = currentUser.UserId;
        DateTime? keptAt = req.Keep ? time.GetUtcNow().UtcDateTime : null;
        var keys = db.UserWorks.Where(uw => uw.UserId == userId && ids.Contains(uw.WorkId)).Select(uw => uw.GroupId ?? uw.WorkId);
        await db.UserWorks
            .Where(uw => uw.UserId == userId && keys.Contains(uw.GroupId ?? uw.WorkId))
            .ExecuteUpdateAsync(u => u.SetProperty(uw => uw.UnavailableKeptAt, keptAt), ct);
        return Results.NoContent();
    }
}
