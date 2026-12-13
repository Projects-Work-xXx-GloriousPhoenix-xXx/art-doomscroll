using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// The Statistics page on the site: works added per day (by status), top artists by works, the first and latest addition,
// copies by platform and the platforms each work is saved from.
// Counts by status are GET /me/stats. Days are the user's local days: tzOffset is minutes east of UTC
// (-new Date().getTimezoneOffset() in the browser), clamped to ±14 h.
public static class GetStatsOverview
{
    private const int TopArtists = 10;

    public record Query(int TzOffset = 0);
    public record Response(DateTime? FirstAddedAt, DateTime? LastAddedAt, List<Day> Days, List<TopArtist> TopArtists,
        List<PlatformCount> Sources, List<Combination> Combinations);
    public record Day(DateOnly Date, int Liked, int Queued, int Disliked);
    public record TopArtist(Guid Id, string DisplayName, string? Handle, string? AvatarUrl, string ProfileUrl,
        ArtistStatus? Status, int Works, int Liked);

    // Saved copies on a platform: a work merged from a Pixiv and an X copy counts once for each.
    public record PlatformCount(Platform Platform, int Works);
    // Works (tiles) saved from exactly these platforms; Merged: of them, those of more than one copy (always, for
    // several platforms; two copies on one platform otherwise).
    public record Combination(List<Platform> Platforms, int Works, int Merged);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/stats/overview", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var offset = TimeSpan.FromMinutes(Math.Clamp(q.TzOffset, -14 * 60, 14 * 60));
        // A merged work counts once (its main entry).
        var works = db.UserWorks.Where(uw => uw.UserId == userId && (uw.GroupId == null || uw.GroupId == uw.WorkId));

        var range = await works
            .GroupBy(_ => 1)
            .Select(g => new { First = g.Min(uw => uw.AddedAt), Last = g.Max(uw => uw.AddedAt) })
            .FirstOrDefaultAsync(ct);

        // Grouped by UTC hour in the database (a few thousand rows at most), then shifted to local days here: the
        // offset may be a half hour (India), which a UTC day boundary would cut wrong.
        var hours = await works
            .GroupBy(uw => new
            {
                Hour = new DateTime(uw.AddedAt.Year, uw.AddedAt.Month, uw.AddedAt.Day, uw.AddedAt.Hour, 0, 0, DateTimeKind.Utc),
                uw.Status,
            })
            .Select(g => new { g.Key.Hour, g.Key.Status, Count = g.Count() })
            .ToListAsync(ct);
        var days = hours
            .GroupBy(h => DateOnly.FromDateTime(h.Hour + offset))
            .OrderBy(g => g.Key)
            .Select(g => new Day(g.Key,
                g.Where(h => h.Status == WorkStatus.Liked).Sum(h => h.Count),
                g.Where(h => h.Status == WorkStatus.Queued).Sum(h => h.Count),
                g.Where(h => h.Status == WorkStatus.Disliked).Sum(h => h.Count)))
            .ToList();

        var top = await works
            .GroupBy(uw => uw.Work.ArtistProfile.ArtistId)
            .Select(g => new
            {
                ArtistId = g.Key,
                Works = g.Count(),
                Liked = g.Count(uw => uw.Status == WorkStatus.Liked),
            })
            .OrderByDescending(a => a.Works)
            .ThenByDescending(a => a.Liked)
            .Take(TopArtists)
            .ToListAsync(ct);
        var ids = top.Select(a => a.ArtistId).ToList();
        var artists = await db.Artists
            .Where(a => ids.Contains(a.Id))
            .Select(a => new
            {
                a.Id,
                a.DisplayName,
                Profile = a.Profiles.OrderBy(p => p.Platform).Select(p => new { p.Handle, p.AvatarUrl, p.ProfileUrl }).First(),
                Status = db.UserArtists.Where(ua => ua.UserId == userId && ua.ArtistId == a.Id)
                    .Select(ua => (ArtistStatus?)ua.Status).FirstOrDefault(),
            })
            .ToDictionaryAsync(a => a.Id, ct);

        // Every copy with its work's group key: a few thousand rows, grouped here.
        var copies = await db.UserWorks
            .Where(uw => uw.UserId == userId)
            .Select(uw => new { Key = uw.GroupId ?? uw.WorkId, uw.Work.Platform })
            .ToListAsync(ct);
        var sources = copies
            .GroupBy(c => c.Platform)
            .OrderBy(g => g.Key)
            .Select(g => new PlatformCount(g.Key, g.Count()))
            .ToList();
        var combinations = copies
            .GroupBy(c => c.Key)
            .Select(g => new { Platforms = g.Select(c => c.Platform).Distinct().Order().ToList(), Copies = g.Count() })
            .GroupBy(w => string.Join(',', w.Platforms))
            .Select(g => new Combination(g.First().Platforms, g.Count(), g.Count(w => w.Copies > 1)))
            .OrderByDescending(c => c.Works)
            .ToList();

        return Results.Ok(new Response(range?.First, range?.Last, days,
            top.Where(t => artists.ContainsKey(t.ArtistId)).Select(t =>
            {
                var a = artists[t.ArtistId];
                return new TopArtist(a.Id, a.DisplayName, a.Profile.Handle, a.Profile.AvatarUrl, a.Profile.ProfileUrl,
                    a.Status, t.Works, t.Liked);
            }).ToList(), sources, combinations));
    }
}
