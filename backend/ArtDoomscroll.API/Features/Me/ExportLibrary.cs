using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Everything the user has, as one JSON file (Settings → Export): the account, the works and the artists with
// their statuses and the public platform data needed to find them again (ImportLibrary reads it back).
// Downloaded, not shown: attachment.
public static class ExportLibrary
{
    // Version: the file format, checked by ImportLibrary; raise it when the format changes incompatibly.
    public const int FormatVersion = 1;

    public record Response(int Version, DateTime ExportedAt, Account User, List<ExportedWork> Works, List<ExportedArtist> Artists);
    public record Account(string DisplayName, string Email, DateTime CreatedAt);
    public record ExportedWork(Platform Platform, string ExternalId, string Url, string? Title, string? ThumbnailUrl,
        WorkStatus Status, DateTime AddedAt, DateTime UpdatedAt, WorkArtist Artist, MediaType MediaType,
        // My own changes only: what the tags give comes back by itself.
        List<WorkCategory> Categories);
    // Key: of a shared category (a character, a series); null for one of my own. Removed: I took it off.
    public record WorkCategory(string Name, string? Key, bool Removed);
    public record WorkArtist(string ExternalId, string ProfileUrl, string? Handle, string? DisplayName, string? AvatarUrl);
    public record ExportedArtist(string DisplayName, ArtistStatus Status, string? Note, DateTime AddedAt,
        DateTime UpdatedAt, List<Profile> Profiles);
    public record Profile(Platform Platform, string ExternalId, string ProfileUrl, string? Handle, string? DisplayName,
        string? AvatarUrl);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/export", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, HttpContext http,
        TimeProvider time, CancellationToken ct)
    {
        var userId = currentUser.UserId;

        var account = await db.Users
            .Where(u => u.Id == userId)
            .Select(u => new Account(u.DisplayName, u.Email, u.CreatedAt))
            .FirstOrDefaultAsync(ct);
        if (account is null) return Results.Unauthorized();

        var works = await db.UserWorks
            .Where(uw => uw.UserId == userId)
            .OrderBy(uw => uw.AddedAt)
            .Select(uw => new ExportedWork(
                uw.Work.Platform, uw.Work.ExternalId, uw.Work.Url, uw.Work.Title, uw.Work.ThumbnailUrl,
                uw.Status, uw.AddedAt, uw.UpdatedAt,
                new WorkArtist(uw.Work.ArtistProfile.ExternalId, uw.Work.ArtistProfile.ProfileUrl,
                    uw.Work.ArtistProfile.Handle, uw.Work.ArtistProfile.DisplayName, uw.Work.ArtistProfile.AvatarUrl),
                uw.Work.MediaType,
                db.UserWorkCategories
                    .Where(c => c.UserId == userId && c.WorkId == uw.WorkId)
                    .Join(db.Categories, c => c.CategoryId, c => c.Id, (x, c) => new WorkCategory(c.Name, c.Key, x.Removed))
                    .ToList()))
            .ToListAsync(ct);

        var artists = await db.UserArtists
            .Where(ua => ua.UserId == userId)
            .OrderBy(ua => ua.AddedAt)
            .Select(ua => new ExportedArtist(
                ua.Artist.DisplayName, ua.Status, ua.Note, ua.AddedAt, ua.UpdatedAt,
                ua.Artist.Profiles
                    .Select(p => new Profile(p.Platform, p.ExternalId, p.ProfileUrl, p.Handle, p.DisplayName, p.AvatarUrl))
                    .ToList()))
            .ToListAsync(ct);

        var now = time.GetUtcNow().UtcDateTime;
        http.Response.Headers.ContentDisposition = $"attachment; filename=\"art-doomscroll-{now:yyyy-MM-dd}.json\"";
        return Results.Ok(new Response(FormatVersion, now, account, works, artists));
    }
}
