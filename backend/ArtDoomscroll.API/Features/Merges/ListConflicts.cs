using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;
using ArtDoomscroll.API.Features.Artists;
using ArtDoomscroll.API.Features.Works;

namespace ArtDoomscroll.API.Features.Merges;

// Merged works and artists of my library whose sources have different statuses (docs/duplicates.md, Conflicts),
// each with its sources and their statuses. Choosing one is PATCH /works/{id}/status (or /artists/…), which sets it
// on the whole group.
public static class ListConflicts
{
    public record Response(List<ListWorks.WorkDto> Works, List<ListArtists.ArtistDto> Artists);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/conflicts", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var keys = db.UserWorks
            .Where(uw => uw.UserId == userId && uw.GroupId != null)
            .GroupBy(uw => uw.GroupId!.Value)
            .Select(g => g.Key);
        var mains = db.UserWorks
            .AsNoTracking()
            .Where(m => m.UserId == userId && keys.Contains(m.WorkId) && db.UserWorks
                .Where(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == m.WorkId)
                .Select(s => s.Status)
                .Distinct()
                .Count() > 1)
            .OrderByDescending(m => m.UpdatedAt);
        var works = await ListWorks.Project(mains, db, userId).ToListAsync(ct);

        var artistKeys = db.UserArtists
            .Where(ua => ua.UserId == userId && ua.GroupId != null)
            .GroupBy(ua => ua.GroupId!.Value)
            .Select(g => g.Key);
        var artistMains = db.UserArtists
            .AsNoTracking()
            .Where(m => m.UserId == userId && artistKeys.Contains(m.ArtistId) && db.UserArtists
                .Where(s => s.UserId == userId && (s.GroupId ?? s.ArtistId) == m.ArtistId)
                .Select(s => s.Status)
                .Distinct()
                .Count() > 1)
            .OrderByDescending(m => m.UpdatedAt);
        var artists = await ListArtists.Project(artistMains, db, userId).ToListAsync(ct);
        return Results.Ok(new Response(works, artists));
    }
}
