using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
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
        WorkStatus Status,
        DateTime AddedAt,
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

        var query = db.UserWorks
            .AsNoTracking()
            .Where(uw => uw.UserId == currentUser.UserId);

        if (q.Status is not null)
        {
            query = query.Where(uw => uw.Status == q.Status);
        }

        if (q.Platform is not null)
        {
            query = query.Where(uw => uw.Work.Platform == q.Platform);
        }

        if (q.ArtistId is not null)
        {
            query = query.Where(uw => uw.Work.ArtistProfile.ArtistId == q.ArtistId);
        }

        // ?search= may repeat (e.g. romaji and its kana): a work matches if any field contains any of the terms.
        var patterns = SqlLike.ContainsPatterns(q.Search);
        if (patterns.Length > 0)
        {
            query = query.Where(uw =>
                patterns.Any(p => EF.Functions.ILike(uw.Work.Title!, p)) ||
                patterns.Any(p => EF.Functions.ILike(uw.Work.ArtistProfile.Artist.DisplayName, p)) ||
                patterns.Any(p => EF.Functions.ILike(uw.Work.ArtistProfile.Handle!, p)));
        }

        var totalCount = await query.CountAsync(ct);

        var ordered = q.Sort == WorkSort.Oldest
            ? query.OrderBy(uw => uw.AddedAt)
            : query.OrderByDescending(uw => uw.AddedAt);

        var items = await ordered
            .ThenBy(uw => uw.WorkId)
            .Skip((page - 1) * pageSize)
            .Take(pageSize)
            .Select(uw => new WorkDto(
                Id: uw.Work.Id,
                Platform: uw.Work.Platform,
                ExternalId: uw.Work.ExternalId,
                Url: uw.Work.Url,
                Title: uw.Work.Title,
                ThumbnailUrl: uw.Work.ThumbnailUrl,
                Status: uw.Status,
                AddedAt: uw.AddedAt,
                Artist: new WorkArtistDto(
                    Id: uw.Work.ArtistProfile.ArtistId,
                    DisplayName: uw.Work.ArtistProfile.Artist.DisplayName,
                    Handle: uw.Work.ArtistProfile.Handle,
                    ProfileUrl: uw.Work.ArtistProfile.ProfileUrl,
                    AvatarUrl: uw.Work.ArtistProfile.AvatarUrl,
                    Status: db.UserArtists
                        .AsNoTracking()
                        .Where(ua => ua.UserId == currentUser.UserId && ua.ArtistId == uw.Work.ArtistProfile.ArtistId)
                        .Select(ua => (ArtistStatus?)ua.Status)
                        .FirstOrDefault())))
            .ToListAsync(ct);

        return Results.Ok(new Page<WorkDto>(page, pageSize, totalCount, items));
    }
}
