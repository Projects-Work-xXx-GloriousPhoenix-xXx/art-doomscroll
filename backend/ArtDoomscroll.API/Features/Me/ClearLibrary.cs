using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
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

        var removedWorks = workStatuses.Length == 0 ? [] : await db.UserWorks
            .Where(uw => uw.UserId == userId && workStatuses.Contains(uw.Status))
            .Select(uw => uw.WorkId)
            .ToListAsync(ct);
        var worksDeleted = removedWorks.Count == 0 ? 0 : await db.UserWorks
            .Where(uw => uw.UserId == userId && removedWorks.Contains(uw.WorkId))
            .ExecuteDeleteAsync(ct);
        var removedArtists = artistStatuses.Length == 0 ? [] : await db.UserArtists
            .Where(ua => ua.UserId == userId && artistStatuses.Contains(ua.Status))
            .Select(ua => ua.ArtistId)
            .ToListAsync(ct);
        var artistsDeleted = removedArtists.Count == 0 ? 0 : await db.UserArtists
            .Where(ua => ua.UserId == userId && removedArtists.Contains(ua.ArtistId))
            .ExecuteDeleteAsync(ct);
        // Merged groups that lost their main get a new one (a conflict can lose only some of its sources).
        await LibraryGroups.RepairWorkGroupsAsync(db, userId, removedWorks, ct);
        await LibraryGroups.RepairArtistGroupsAsync(db, userId, removedArtists, ct);

        await transaction.CommitAsync(ct);
        return Results.Ok(new Response(worksDeleted, artistsDeleted));
    }
}
