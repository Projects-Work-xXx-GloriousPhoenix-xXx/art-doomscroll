using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

// The site's bulk actions: removes many works from my library at once, each as a whole merged work (as DeleteWork
// with ?group=true). Ids not in my library are skipped. The shared catalog stays. Returns how many tiles went.
public static class DeleteWorks
{
    public record Request(Guid[]? WorkIds);
    public record Response(int Removed);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/works/delete", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var ids = req.WorkIds?.Distinct().ToArray() ?? [];
        if (ids.Length == 0 || ids.Length > UpdateWorkStatuses.MaxIds)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["workIds"] = [$"Choose 1 to {UpdateWorkStatuses.MaxIds} works"],
            });
        }

        var userId = currentUser.UserId;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var keys = await db.UserWorks
            .Where(uw => uw.UserId == userId && ids.Contains(uw.WorkId))
            .Select(uw => uw.GroupId ?? uw.WorkId)
            .Distinct()
            .ToListAsync(ct);
        var removed = keys.Count == 0 ? [] : await db.UserWorks
            .Where(uw => uw.UserId == userId && keys.Contains(uw.GroupId ?? uw.WorkId))
            .Select(uw => uw.WorkId)
            .ToListAsync(ct);
        if (removed.Count > 0)
        {
            await db.UserWorks.Where(uw => uw.UserId == userId && removed.Contains(uw.WorkId)).ExecuteDeleteAsync(ct);
            await LibraryGroups.RepairWorkGroupsAsync(db, userId, removed, ct);
        }
        await transaction.CommitAsync(ct);
        return Results.Ok(new Response(keys.Count));
    }
}
