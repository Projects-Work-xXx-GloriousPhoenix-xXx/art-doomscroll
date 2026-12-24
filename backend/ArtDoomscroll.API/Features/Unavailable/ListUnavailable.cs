using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Works;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Unavailable;

// Works of my library whose picture is gone from its site (docs/unavailable.md), until I keep or remove them. A merged
// work is here only when every copy of it is gone.
public static class ListUnavailable
{
    public record Response(List<ListWorks.WorkDto> Works);
    public record CountResponse(int Count);

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapGet("/me/unavailable", Handle);
        app.MapGet("/me/unavailable/count", Count);
    }

    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var mains = Waiting(db, userId).OrderByDescending(m => m.Work.PictureMissingSince).ThenBy(m => m.WorkId);
        return Results.Ok(new Response(await ListWorks.Project(mains, db, userId).ToListAsync(ct)));
    }

    private static async Task<IResult> Count(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct) =>
        Results.Ok(new CountResponse(await Waiting(db, currentUser.UserId).CountAsync(ct)));

    // The main entries of such works. Kept counts for the time it was gone then: back and gone again asks again.
    internal static IQueryable<UserWork> Waiting(AppDoomscrollDbContext db, Guid userId)
    {
        var asked = db.UserWorks
            .Where(uw => uw.UserId == userId && uw.Work.PictureUnavailable
                && (uw.UnavailableKeptAt == null || uw.UnavailableKeptAt < uw.Work.PictureMissingSince))
            .Select(uw => uw.GroupId ?? uw.WorkId);
        return db.UserWorks.AsNoTracking()
            .Where(m => m.UserId == userId && (m.GroupId == null || m.GroupId == m.WorkId) && asked.Contains(m.WorkId)
                && !db.UserWorks.Any(s => s.UserId == userId && (s.GroupId ?? s.WorkId) == m.WorkId && !s.Work.PictureUnavailable));
    }
}
