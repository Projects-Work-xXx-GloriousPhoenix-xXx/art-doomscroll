using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Clear library: removes the user's works and/or artists with the given statuses (an empty or missing
// list removes none of that kind). Only the user's own library entries go; the shared catalog of works and
// artists stays. Returns how many were removed.
public static class ClearLibrary
{
    public record Request(WorkStatus[]? WorkStatuses, ArtistStatus[]? ArtistStatuses);
    public record Response(int WorksDeleted, int ArtistsDeleted);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/library/clear", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var workStatuses = req.WorkStatuses ?? [];
        var artistStatuses = req.ArtistStatuses ?? [];
        if (workStatuses.Length == 0 && artistStatuses.Length == 0)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["workStatuses"] = ["Choose at least one work or artist status"],
            });
        }

        var userId = currentUser.UserId;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);

        var worksDeleted = workStatuses.Length == 0 ? 0 : await db.UserWorks
            .Where(uw => uw.UserId == userId && workStatuses.Contains(uw.Status))
            .ExecuteDeleteAsync(ct);
        var artistsDeleted = artistStatuses.Length == 0 ? 0 : await db.UserArtists
            .Where(ua => ua.UserId == userId && artistStatuses.Contains(ua.Status))
            .ExecuteDeleteAsync(ct);

        await transaction.CommitAsync(ct);
        return Results.Ok(new Response(worksDeleted, artistsDeleted));
    }
}
