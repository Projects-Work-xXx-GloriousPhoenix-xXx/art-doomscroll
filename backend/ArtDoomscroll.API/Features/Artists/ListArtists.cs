using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Artists;

public static class ListArtists
{
    public const int RecentWorksCount = 4;

    public record ArtistProfileDto(Platform Platform, string? Handle, string ProfileUrl, string? AvatarUrl);

    public record ArtistWorkDto(Guid Id, string Url, string? ThumbnailUrl, MediaType MediaType, WorkStatus Status);

    public record ArtistDto(
        Guid Id,
        string DisplayName,
        ArtistStatus Status,
        string? Note,
        DateTime AddedAt,
        List<ArtistProfileDto> Profiles,
        int WorkCount,
        List<ArtistWorkDto> RecentWorks,
        // Merged artists (docs/duplicates.md): every artist of the group, the main first; one for an ordinary one.
        // Profiles, WorkCount and RecentWorks cover them all. Conflict: their statuses differ.
        List<ArtistSourceDto> Sources,
        bool Conflict);

    public record ArtistSourceDto(Guid Id, string DisplayName, ArtistStatus Status);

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

        var matching = Filter(db, currentUser.UserId, q.Status, q.Platform);
        matching = WhereSearch(matching, SqlLike.ContainsPatterns(q.Search));
        var query = Groups(db, currentUser.UserId, matching);

        var totalCount = await query.CountAsync(ct);

        var items = await Project(query
                .OrderByDescending(ua => ua.AddedAt)
                .ThenBy(ua => ua.ArtistId)
                .Skip((page - 1) * pageSize)
                .Take(pageSize), db, currentUser.UserId)
            .ToListAsync(ct);

        return Results.Ok(new Page<ArtistDto>(page, pageSize, totalCount, items));
    }

    // The building blocks below are shared with SimilarArtists, so both lists filter and look the same.

    // One row per group of my artists (its main entry), for the groups with an entry in `matching`.
    internal static IQueryable<UserArtist> Groups(AppDoomscrollDbContext db, Guid userId, IQueryable<UserArtist> matching)
    {
        var keys = matching.Select(ua => ua.GroupId ?? ua.ArtistId);
        return db.UserArtists
            .AsNoTracking()
            .Where(m => m.UserId == userId && (m.GroupId == null || m.GroupId == m.ArtistId) && keys.Contains(m.ArtistId));
    }

    // My artists, narrowed by the tab (status) and platform filters.
    internal static IQueryable<UserArtist> Filter(AppDoomscrollDbContext db, Guid userId,
        ArtistStatus? status, Platform? platform)
    {
        var query = db.UserArtists
            .AsNoTracking()
            .Where(ua => ua.UserId == userId);

        if (status is not null)
        {
            query = query.Where(ua => ua.Status == status);
        }

        if (platform is not null)
        {
            query = query.Where(ua => ua.Artist.Profiles.Any(p => p.Platform == platform));
        }

        return query;
    }

    // ?search= may repeat (e.g. romaji and its kana): an artist matches if any name contains any of the terms.
    // No patterns, no filtering.
    internal static IQueryable<UserArtist> WhereSearch(IQueryable<UserArtist> query, string[] patterns) =>
        patterns.Length == 0
            ? query
            : query.Where(ua =>
                patterns.Any(t => EF.Functions.ILike(ua.Artist.DisplayName, t)) ||
                ua.Artist.Profiles.Any(p =>
                    patterns.Any(t => EF.Functions.ILike(p.Handle!, t)) ||
                    patterns.Any(t => EF.Functions.ILike(p.DisplayName!, t))));

    // The response shape of a group's main entry, with my works by all its artists (through any of their profiles):
    // a count and the latest few, for previews; a merged work once. Subqueries in the projection: EF sends one SQL
    // query for the page, not one per artist.
    internal static IQueryable<ArtistDto> Project(IQueryable<UserArtist> query, AppDoomscrollDbContext db, Guid userId)
    {
        var myWorks = db.UserWorks.Where(uw => uw.UserId == userId && (uw.GroupId == null || uw.GroupId == uw.WorkId));
        var mine = db.UserArtists.Where(s => s.UserId == userId);

        return query.Select(ua => new ArtistDto(
            Id: ua.Artist.Id,
            DisplayName: ua.Artist.DisplayName,
            Status: ua.Status,
            Note: ua.Note,
            AddedAt: ua.AddedAt,
            Profiles: db.ArtistProfiles
                .Where(p => mine.Any(s => (s.GroupId ?? s.ArtistId) == ua.ArtistId && s.ArtistId == p.ArtistId))
                .OrderBy(p => p.ArtistId != ua.ArtistId)
                .Select(p => new ArtistProfileDto(
                    p.Platform,
                    p.Handle,
                    p.ProfileUrl,
                    p.AvatarUrl
                )).ToList(),
            WorkCount: myWorks.Count(uw => mine.Any(s =>
                (s.GroupId ?? s.ArtistId) == ua.ArtistId && s.ArtistId == uw.Work.ArtistProfile.ArtistId)),
            RecentWorks: myWorks
                .Where(uw => mine.Any(s =>
                    (s.GroupId ?? s.ArtistId) == ua.ArtistId && s.ArtistId == uw.Work.ArtistProfile.ArtistId))
                .OrderByDescending(uw => uw.AddedAt)
                .ThenBy(uw => uw.WorkId)
                .Take(RecentWorksCount)
                .Select(uw => new ArtistWorkDto(uw.Work.Id, uw.Work.Url, uw.Work.ThumbnailUrl, uw.Work.MediaType, uw.Status))
                .ToList(),
            Sources: mine
                .Where(s => (s.GroupId ?? s.ArtistId) == ua.ArtistId)
                .OrderBy(s => s.ArtistId != ua.ArtistId)
                .ThenBy(s => s.AddedAt)
                .Select(s => new ArtistSourceDto(s.ArtistId, s.Artist.DisplayName, s.Status))
                .ToList(),
            Conflict: mine
                .Where(s => (s.GroupId ?? s.ArtistId) == ua.ArtistId)
                .Select(s => s.Status)
                .Distinct()
                .Count() > 1
        ));
    }
}
