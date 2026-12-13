using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

// The site's bulk actions: one status for many works at once. As UpdateWorkStatus, the status is the group's: every
// source of a merged work gets it. Ids not in my library are skipped. Returns how many tiles (groups) changed.
public static class UpdateWorkStatuses
{
    public const int MaxIds = 500;
    public record Request(Guid[]? WorkIds, WorkStatus? Status);
    public record Response(int Updated);

    public static void Map(IEndpointRouteBuilder app) => app.MapPatch("/works/status", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var ids = req.WorkIds?.Distinct().ToArray() ?? [];
        var errors = new Dictionary<string, string[]>();
        if (ids.Length == 0) errors.Add("workIds", ["Choose at least one work"]);
        if (ids.Length > MaxIds) errors.Add("workIds", [$"At most {MaxIds} works at once"]);
        if (req.Status is null) errors.Add("status", ["Required field"]);
        if (errors.Count != 0) return Results.ValidationProblem(errors);

        var userId = currentUser.UserId;
        var keys = await db.UserWorks
            .Where(uw => uw.UserId == userId && ids.Contains(uw.WorkId))
            .Select(uw => uw.GroupId ?? uw.WorkId)
            .Distinct()
            .ToListAsync(ct);
        if (keys.Count == 0) return Results.Ok(new Response(0));

        var status = req.Status!.Value;
        var now = DateTime.UtcNow;
        await db.UserWorks
            .Where(uw => uw.UserId == userId && keys.Contains(uw.GroupId ?? uw.WorkId))
            .ExecuteUpdateAsync(u => u.SetProperty(uw => uw.Status, status).SetProperty(uw => uw.UpdatedAt, now), ct);
        return Results.Ok(new Response(keys.Count));
    }
}
