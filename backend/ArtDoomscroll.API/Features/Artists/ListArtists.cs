using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

public static class ListArtists
{
    public const int RecentWorksCount = 4;

    public record ArtistProfileDto(Platform Platform, string? Handle, string ProfileUrl, string? AvatarUrl);

    public record ArtistWorkDto(Guid Id, string Url, string? ThumbnailUrl, WorkStatus Status);

    public record ArtistDto(
        Guid Id,
        string DisplayName,
        ArtistStatus Status,
        string? Note,
        DateTime AddedAt,
        List<ArtistProfileDto> Profiles,
        int WorkCount,
        List<ArtistWorkDto> RecentWorks);

    public record Query(
        int Page = 1,
        int PageSize = 10,
        ArtistStatus? Status = null,
        Platform? Platform = null,
        string[]? Search = null);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/artists", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var page = Math.Max(q.Page, 1);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);

        var query = db.UserArtists
            .AsNoTracking()
            .Where(ua => ua.UserId == currentUser.UserId);

        if (q.Status is not null)
        {
            query = query.Where(ua => ua.Status == q.Status);
        }

        if (q.Platform is not null)
        {
            query = query.Where(ua => ua.Artist.Profiles.Any(p => p.Platform == q.Platform));
        }

        // ?search= may repeat (e.g. romaji and its kana): an artist matches if any name contains any of the terms.
        var patterns = SqlLike.ContainsPatterns(q.Search);
        if (patterns.Length > 0)
        {
            query = query.Where(ua =>
                patterns.Any(t => EF.Functions.ILike(ua.Artist.DisplayName, t)) ||
                ua.Artist.Profiles.Any(p =>
                    patterns.Any(t => EF.Functions.ILike(p.Handle!, t)) ||
                    patterns.Any(t => EF.Functions.ILike(p.DisplayName!, t))));
        }

        var totalCount = await query.CountAsync(ct);

        // My works by each artist (through any of their profiles): a count and the latest few, for previews.
        // Subqueries in the projection: EF sends one SQL query for the page, not one per artist.
        var userId = currentUser.UserId;
        var myWorks = db.UserWorks.Where(uw => uw.UserId == userId);

        var items = await query
            .OrderByDescending(ua => ua.AddedAt)
            .ThenBy(ua => ua.ArtistId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(ua => new ArtistDto(
                Id: ua.Artist.Id,
                DisplayName: ua.Artist.DisplayName,
                Status: ua.Status,
                Note: ua.Note,
                AddedAt: ua.AddedAt,
                Profiles: ua.Artist.Profiles.Select(p => new ArtistProfileDto(
                    Platform: p.Platform,
                    Handle: p.Handle,
                    ProfileUrl: p.ProfileUrl,
                    AvatarUrl: p.AvatarUrl
                )).ToList(),
                WorkCount: myWorks.Count(uw => uw.Work.ArtistProfile.ArtistId == ua.ArtistId),
                RecentWorks: myWorks
                    .Where(uw => uw.Work.ArtistProfile.ArtistId == ua.ArtistId)
                    .OrderByDescending(uw => uw.AddedAt)
                    .ThenBy(uw => uw.WorkId)
                    .Take(RecentWorksCount)
                    .Select(uw => new ArtistWorkDto(uw.Work.Id, uw.Work.Url, uw.Work.ThumbnailUrl, uw.Status))
                    .ToList()
            ))
            .ToListAsync(ct);

        return Results.Ok(new Page<ArtistDto>(page, pageSize, totalCount, items));
    }
}
