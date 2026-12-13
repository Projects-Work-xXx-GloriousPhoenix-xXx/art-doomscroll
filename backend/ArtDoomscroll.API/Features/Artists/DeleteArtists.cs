using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

// The site's bulk actions: removes many artists from my artists at once, each as a whole merged artist (as
// DeleteArtist with ?group=true). Their works stay in the library. Ids not in my library are skipped. Returns how
// many rows went.
public static class DeleteArtists
{
    public record Request(Guid[]? ArtistIds);
    public record Response(int Removed);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/artists/delete", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var ids = req.ArtistIds?.Distinct().ToArray() ?? [];
        if (ids.Length == 0 || ids.Length > UpdateArtistStatuses.MaxIds)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["artistIds"] = [$"Choose 1 to {UpdateArtistStatuses.MaxIds} artists"],
            });
        }

        var userId = currentUser.UserId;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var keys = await db.UserArtists
            .Where(ua => ua.UserId == userId && ids.Contains(ua.ArtistId))
            .Select(ua => ua.GroupId ?? ua.ArtistId)
            .Distinct()
            .ToListAsync(ct);
        var removed = keys.Count == 0 ? [] : await db.UserArtists
            .Where(ua => ua.UserId == userId && keys.Contains(ua.GroupId ?? ua.ArtistId))
            .Select(ua => ua.ArtistId)
            .ToListAsync(ct);
        if (removed.Count > 0)
        {
            await db.UserArtists.Where(ua => ua.UserId == userId && removed.Contains(ua.ArtistId)).ExecuteDeleteAsync(ct);
            await LibraryGroups.RepairArtistGroupsAsync(db, userId, removed, ct);
        }
        await transaction.CommitAsync(ct);
        return Results.Ok(new Response(keys.Count));
    }
}
