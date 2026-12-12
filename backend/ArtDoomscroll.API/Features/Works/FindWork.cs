using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Works.ListWorks;

namespace ArtDoomscroll.API.Features.Works;

// A work of my library by a pasted link (Report duplicate): a Pixiv artwork or an X post. 400 if the link is not
// one, 404 if that work is not in my library. Returns its group, as GET /works does.
public static class FindWork
{
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/works/find", Handle);
    private static async Task<IResult> Handle(string? url, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        if (WorkUrl.Parse(url) is not var (platform, externalId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["url"] = ["Not a link to a Pixiv artwork or an X post"],
            });
        }

        var userId = currentUser.UserId;
        var key = await db.UserWorks
            .Where(uw => uw.UserId == userId && uw.Work.Platform == platform && uw.Work.ExternalId == externalId)
            .Select(uw => (Guid?)(uw.GroupId ?? uw.WorkId))
            .FirstOrDefaultAsync(ct);
        if (key is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Work not found",
                detail: "This work is not in your library.");
        }

        var work = await Project(db.UserWorks.AsNoTracking().Where(m => m.UserId == userId && m.WorkId == key), db, userId)
            .FirstAsync(ct);
        return Results.Ok(work);
    }
}
