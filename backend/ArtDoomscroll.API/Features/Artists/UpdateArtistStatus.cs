using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

public static class UpdateArtistStatus
{
    public record Request(ArtistStatus? Status);
    public record Response(ArtistStatus NewStatus);
    public static void Map(IEndpointRouteBuilder app) => app.MapPatch("/artists/{artistId:guid}/status", Handle);
    private static async Task<IResult> Handle(Guid artistId, Request req,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var validationErrors = new Dictionary<string, string[]>();
        if (req.Status is null)
        {
            validationErrors.Add("status", ["Required field"]);
        }
        if (validationErrors.Count != 0)
        {
            return Results.ValidationProblem(validationErrors);
        }

        var status = req.Status!.Value;
        var userArtist = await db.UserArtists
            .FirstOrDefaultAsync(ua => ua.ArtistId == artistId && ua.UserId == currentUser.UserId, ct);

        if (userArtist is null)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Artist not found",
                detail: $"Artist with id '{artistId}' was not found in your library.");
        }

        // The status is the group's: every artist of a merged one gets it (docs/duplicates.md).
        var key = userArtist.GroupId ?? userArtist.ArtistId;
        var now = DateTime.UtcNow;
        await db.UserArtists
            .Where(ua => ua.UserId == currentUser.UserId && (ua.GroupId ?? ua.ArtistId) == key)
            .ExecuteUpdateAsync(u => u.SetProperty(ua => ua.Status, status).SetProperty(ua => ua.UpdatedAt, now), ct);
        userArtist.Status = status;
        return Results.Ok(new Response(userArtist.Status));
    }
}
