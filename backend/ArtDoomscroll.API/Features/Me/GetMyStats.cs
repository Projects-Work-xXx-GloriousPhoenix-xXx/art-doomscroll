using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

public static class GetMyStats
{
    public record Response(Dictionary<WorkStatus, int> Works, Dictionary<ArtistStatus, int> Artists);
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/stats", Handle);
    // platform / mediaType / categoryId / uncategorized: the filter. Then each work count is what GET /works shows under that status
    // with the filter (a merged work counts if any source matches); the artist counts stay whole.
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct,
        Platform? platform = null, MediaType? mediaType = null, Guid? categoryId = null, bool uncategorized = false)
    {
        var userId = currentUser.UserId;

        // A merged work counts once, by its main entry's status (a conflict is settled before long).
        var works = await db.UserWorks
            .Where(uw => uw.UserId == userId && (uw.GroupId == null || uw.GroupId == uw.WorkId))
            .GroupBy(uw => uw.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var artists = await db.UserArtists
            .Where(ua => ua.UserId == userId && (ua.GroupId == null || ua.GroupId == ua.ArtistId))
            .GroupBy(ua => ua.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(ct);

        var workCounts = Enum.GetValues<WorkStatus>().ToDictionary(s => s, s => works.FirstOrDefault(w => w.Status == s)?.Count ?? 0);
        if (platform is not null || mediaType is not null || categoryId is not null || uncategorized)
        {
            foreach (var status in Enum.GetValues<WorkStatus>())
            {
                workCounts[status] = await ListWorks.Groups(db, userId,
                    ListWorks.Filter(db, userId, status, platform, null, mediaType, categoryId, uncategorized)).CountAsync(ct);
            }
        }

        return Results.Ok(new Response(
            workCounts,
            Enum.GetValues<ArtistStatus>().ToDictionary(s => s, s => artists.FirstOrDefault(a => a.Status == s)?.Count ?? 0)));
    }
}
