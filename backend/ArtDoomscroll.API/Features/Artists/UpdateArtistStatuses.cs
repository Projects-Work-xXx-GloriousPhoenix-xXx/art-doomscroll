using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

// The site's bulk actions: one status for many artists at once. As UpdateArtistStatus, the status is the group's: every
// artist of a merged one gets it. Ids not in my library are skipped. Returns how many rows (groups) changed.
public static class UpdateArtistStatuses
{
    public const int MaxIds = 500;
    public record Request(Guid[]? ArtistIds, ArtistStatus? Status);
    public record Response(int Updated);

    public static void Map(IEndpointRouteBuilder app) => app.MapPatch("/artists/status", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var ids = req.ArtistIds?.Distinct().ToArray() ?? [];
        var errors = new Dictionary<string, string[]>();
        if (ids.Length == 0) errors.Add("artistIds", ["Choose at least one artist"]);
        if (ids.Length > MaxIds) errors.Add("artistIds", [$"At most {MaxIds} artists at once"]);
        if (req.Status is null) errors.Add("status", ["Required field"]);
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        var userId = currentUser.UserId;
        var keys = await db.UserArtists
            .Where(ua => ua.UserId == userId && ids.Contains(ua.ArtistId))
            .Select(ua => ua.GroupId ?? ua.ArtistId)
            .Distinct()
            .ToListAsync(ct);
        if (keys.Count == 0) return Results.Ok(new Response(0));

        var status = req.Status!.Value;
        var now = DateTime.UtcNow;
        await db.UserArtists
            .Where(ua => ua.UserId == userId && keys.Contains(ua.GroupId ?? ua.ArtistId))
            .ExecuteUpdateAsync(u => u.SetProperty(ua => ua.Status, status).SetProperty(ua => ua.UpdatedAt, now), ct);
        return Results.Ok(new Response(keys.Count));
    }
}
