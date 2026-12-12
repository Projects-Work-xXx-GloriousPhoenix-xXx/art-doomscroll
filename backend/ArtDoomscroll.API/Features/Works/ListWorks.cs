using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

public static class ListWorks
{
    public record WorkDto(
        Guid Id,
        Platform Platform,
        string ExternalId,
        string Url,
        string? Title,
        string? ThumbnailUrl,
        MediaType MediaType,
        WorkStatus Status,
        DateTime AddedAt,
        DateTime UpdatedAt,
        WorkArtistDto Artist);

    public record WorkArtistDto(
        Guid Id,
        string DisplayName,
        string? Handle,
        string ProfileUrl,
        string? AvatarUrl,
        ArtistStatus? Status);

    public record Query(
        int Page = 1,
        int PageSize = 10,
        WorkStatus? Status = null,
        Platform? Platform = null,
        Guid? ArtistId = null,
        string[]? Search = null,
        WorkSort Sort = WorkSort.Newest);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/works", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var page = Math.Max(q.Page, 1);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);

        var query = Filter(db, currentUser.UserId, q.Status, q.Platform, q.ArtistId);
        query = WhereSearch(query, SqlLike.ContainsPatterns(q.Search));

        var totalCount = await query.CountAsync(ct);

        var ordered = q.Sort switch
        {
            WorkSort.Oldest => query.OrderBy(uw => uw.AddedAt),
            WorkSort.Updated => query.OrderByDescending(uw => uw.UpdatedAt),
            // Same-named artists stay apart (then by id); within an artist, newest first.
            WorkSort.Artist => query
                .OrderBy(uw => uw.Work.ArtistProfile.Artist.DisplayName)
                .ThenBy(uw => uw.Work.ArtistProfile.ArtistId)
                .ThenByDescending(uw => uw.AddedAt),
            _ => query.OrderByDescending(uw => uw.AddedAt),
        };

        var items = await Project(ordered
                .ThenBy(uw => uw.WorkId)
                .Skip((page - 1) * pageSize)
                .Take(pageSize), db, currentUser.UserId)
            .ToListAsync(ct);

        return Results.Ok(new Page<WorkDto>(page, pageSize, totalCount, items));
    }

    // The building blocks below are shared with SimilarWorks, so both lists filter and look the same.

    // My works, narrowed by the tab (status), platform and artist filters.
    internal static IQueryable<UserWork> Filter(AppDoomscrollDbContext db, Guid userId,
        WorkStatus? status, Platform? platform, Guid? artistId)
    {
        var query = db.UserWorks
            .AsNoTracking()
            .Where(uw => uw.UserId == userId);

        if (status is not null)
        {
            query = query.Where(uw => uw.Status == status);
        }

        if (platform is not null)
        {
            query = query.Where(uw => uw.Work.Platform == platform);
        }

        if (artistId is not null)
        {
            query = query.Where(uw => uw.Work.ArtistProfile.ArtistId == artistId);
        }

        return query;
    }

    // ?search= may repeat (e.g. romaji and its kana): a work matches if any field contains any of the terms.
    // No patterns, no filtering.
    internal static IQueryable<UserWork> WhereSearch(IQueryable<UserWork> query, string[] patterns) =>
        patterns.Length == 0
            ? query
            : query.Where(uw =>
                patterns.Any(p => EF.Functions.ILike(uw.Work.Title!, p)) ||
                patterns.Any(p => EF.Functions.ILike(uw.Work.ArtistProfile.Artist.DisplayName, p)) ||
                patterns.Any(p => EF.Functions.ILike(uw.Work.ArtistProfile.Handle!, p)));

    // The response shape; the artist's status is mine (a subquery per row, sent as one SQL query).
    internal static IQueryable<WorkDto> Project(IQueryable<UserWork> query, AppDoomscrollDbContext db, Guid userId) =>
        query.Select(uw => new WorkDto(
            Id: uw.Work.Id,
            Platform: uw.Work.Platform,
            ExternalId: uw.Work.ExternalId,
            Url: uw.Work.Url,
            Title: uw.Work.Title,
            ThumbnailUrl: uw.Work.ThumbnailUrl,
            MediaType: uw.Work.MediaType,
            Status: uw.Status,
            AddedAt: uw.AddedAt,
            UpdatedAt: uw.UpdatedAt,
            Artist: new WorkArtistDto(
                Id: uw.Work.ArtistProfile.ArtistId,
                DisplayName: uw.Work.ArtistProfile.Artist.DisplayName,
                Handle: uw.Work.ArtistProfile.Handle,
                ProfileUrl: uw.Work.ArtistProfile.ProfileUrl,
                AvatarUrl: uw.Work.ArtistProfile.AvatarUrl,
                Status: db.UserArtists
                    .AsNoTracking()
                    .Where(ua => ua.UserId == userId && ua.ArtistId == uw.Work.ArtistProfile.ArtistId)
                    .Select(ua => (ArtistStatus?)ua.Status)
                    .FirstOrDefault())));
}
