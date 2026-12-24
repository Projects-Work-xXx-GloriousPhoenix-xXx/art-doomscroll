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
        WorkArtistDto Artist,
        // Merged works (docs/duplicates.md): every source of the group, the main first; one for an ordinary work.
        // Conflict: the sources' statuses differ (after a merge, until one status is chosen).
        List<WorkSourceDto> Sources,
        bool Conflict,
        // Its picture is gone from the site, and so is every other copy's (docs/unavailable.md); null while one is there.
        DateTime? UnavailableSince);

    public record WorkSourceDto(
        Guid Id,
        Platform Platform,
        string ExternalId,
        string Url,
        // Tells the copies apart when several are on one platform (a comic in three languages).
        string? Title,
        MediaType MediaType,
        WorkStatus Status,
        DateTime? PublishedAt);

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
        WorkSort Sort = WorkSort.Newest,
        MediaType? MediaType = null);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/works", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var page = Math.Max(q.Page, 1);
        var pageSize = Math.Clamp(q.PageSize, 1, 100);

        var matching = Filter(db, currentUser.UserId, q.Status, q.Platform, q.ArtistId, q.MediaType);
        matching = WhereSearch(matching, SqlLike.ContainsPatterns(q.Search));
        var query = Groups(db, currentUser.UserId, matching);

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
            WorkSort.Platform => query
                .OrderBy(uw => uw.Work.Platform)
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

    // One row per group of my library (its main entry), for the groups with an entry in `matching`: a merged work
    // is one item, found by any of its sources (a conflict shows under every status it has).
    internal static IQueryable<UserWork> Groups(AppDoomscrollDbContext db, Guid userId, IQueryable<UserWork> matching)
    {
        var keys = matching.Select(uw => uw.GroupId ?? uw.WorkId);
        return db.UserWorks
            .AsNoTracking()
            .Where(m => m.UserId == userId && (m.GroupId == null || m.GroupId == m.WorkId) && keys.Contains(m.WorkId));
    }

    // My works, narrowed by the tab (status), platform and artist filters.
    internal static IQueryable<UserWork> Filter(AppDoomscrollDbContext db, Guid userId,
        WorkStatus? status, Platform? platform, Guid? artistId, MediaType? mediaType = null)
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

        if (mediaType is not null)
        {
            query = query.Where(uw => uw.Work.MediaType == mediaType);
        }

        if (artistId is not null)
        {
            // The artist and, if merged in my library, every artist of its group.
            var key = db.UserArtists
                .Where(ua => ua.UserId == userId && ua.ArtistId == artistId)
                .Select(ua => ua.GroupId ?? ua.ArtistId);
            var group = db.UserArtists
                .Where(ua => ua.UserId == userId && key.Contains(ua.GroupId ?? ua.ArtistId))
                .Select(ua => ua.ArtistId);
            query = query.Where(uw =>
                uw.Work.ArtistProfile.ArtistId == artistId || group.Contains(uw.Work.ArtistProfile.ArtistId));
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

    // The response shape of a group's main entry; the artist's status is mine (subqueries per row, one SQL query).
    internal static IQueryable<WorkDto> Project(IQueryable<UserWork> query, AppDoomscrollDbContext db, Guid userId) =>
        query.Select(uw => new WorkDto(
            Id: uw.Work.Id,
            Platform: uw.Work.Platform,
            ExternalId: uw.Work.ExternalId,
            Url: uw.Work.Url,
            Title: uw.Work.Title,
            // The main's picture is gone: a copy's that is still there.
            ThumbnailUrl: !uw.Work.PictureUnavailable ? uw.Work.ThumbnailUrl : db.UserWorks
                .Where(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == uw.WorkId
                    && !s.Work.PictureUnavailable && s.Work.ThumbnailUrl != null)
                .OrderBy(s => s.AddedAt)
                .Select(s => s.Work.ThumbnailUrl)
                .FirstOrDefault() ?? uw.Work.ThumbnailUrl,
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
                    .FirstOrDefault()),
            Sources: db.UserWorks
                .Where(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == uw.WorkId)
                .OrderBy(s => s.WorkId != uw.WorkId)
                .ThenBy(s => s.Work.PublishedAt == null)
                .ThenBy(s => s.Work.PublishedAt)
                .ThenBy(s => s.AddedAt)
                .Select(s => new WorkSourceDto(s.WorkId, s.Work.Platform, s.Work.ExternalId, s.Work.Url,
                    s.Work.Title, s.Work.MediaType, s.Status, s.Work.PublishedAt))
                .ToList(),
            Conflict: db.UserWorks
                .Where(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == uw.WorkId)
                .Select(s => s.Status)
                .Distinct()
                .Count() > 1,
            UnavailableSince: !uw.Work.PictureUnavailable || db.UserWorks
                .Any(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == uw.WorkId && !s.Work.PictureUnavailable)
                ? null : uw.Work.PictureMissingSince));
}
