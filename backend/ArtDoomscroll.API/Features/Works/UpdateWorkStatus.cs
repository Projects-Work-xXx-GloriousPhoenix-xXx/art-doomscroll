using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

// The status is the group's (docs/duplicates.md): every source of a merged work gets it, which also settles a
// conflict.
public static class UpdateWorkStatus
{
    public record Request(WorkStatus? Status);
    public record Response(WorkStatus NewStatus);
    public static void Map(IEndpointRouteBuilder app) => app.MapPatch("/works/{workId:guid}/status", Handle);
    private static async Task<IResult> Handle(Guid workId, Request req,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var validationErrors = new Dictionary<string, string[]>();
        if (req.Status is null)
        {
            validationErrors.Add("status", ["Required field"]);
        }
        if (validationErrors.Count != 0)
        {
            return Results.ValidationProblem(validationErrors);
        }

        var status = req.Status!.Value;
        var userWork = await db.UserWorks
            .FirstOrDefaultAsync(uw => uw.WorkId == workId && uw.UserId == currentUser.UserId, ct);

        if (userWork is null)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Work not found",
                detail: $"Work with id '{workId}' was not found in your library.");
        }

        var key = userWork.GroupId ?? userWork.WorkId;
        var now = DateTime.UtcNow;
        await db.UserWorks
            .Where(uw => uw.UserId == currentUser.UserId && (uw.GroupId ?? uw.WorkId) == key)
            .ExecuteUpdateAsync(u => u.SetProperty(uw => uw.Status, status).SetProperty(uw => uw.UpdatedAt, now), ct);
        userWork.Status = status;
        return Results.Ok(new Response(userWork.Status));
    }
}
