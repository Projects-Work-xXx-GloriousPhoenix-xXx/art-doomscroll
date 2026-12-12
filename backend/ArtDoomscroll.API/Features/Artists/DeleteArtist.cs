using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

public static class DeleteArtist
{
    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/artists/{id:guid}", Handle);
    // One artist; ?group=true the whole merged artist (the site's row). The rest of a group stays merged.
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct,
        bool group = false)
    {
        var userArtist = await db.UserArtists
            .Where(ua => ua.UserId == currentUser.UserId && ua.ArtistId == id)
            .FirstOrDefaultAsync(ct);

        if (userArtist is null)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Artist not found",
                detail: $"Artist with id '{id}' was not found in your library."
            );
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var key = userArtist.GroupId ?? userArtist.ArtistId;
        var removed = group
            ? await db.UserArtists
                .Where(ua => ua.UserId == currentUser.UserId && (ua.GroupId ?? ua.ArtistId) == key)
                .ToListAsync(ct)
            : [userArtist];
        db.UserArtists.RemoveRange(removed);
        await db.SaveChangesAsync(ct);
        await LibraryGroups.RepairArtistGroupsAsync(db, currentUser.UserId, removed.Select(ua => ua.ArtistId).ToList(), ct);
        await transaction.CommitAsync(ct);

        return Results.NoContent();
    }
}
