using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Http.HttpResults;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Merges;

// Merges works of my library into one (docs/duplicates.md, step 1): their groups become one group, with the main
// given or the earliest published source. Only my library changes; statuses stay as they were, so differing ones are
// a conflict until one is chosen. Logged, so DELETE /me/merges/{id} undoes it.
public static class MergeWorks
{
    public record Request(Guid[]? WorkIds, Guid? MainWorkId);
    public record Response(Guid MergeId, Guid GroupId, bool Conflict);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/merges/works", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var ids = (req.WorkIds ?? []).Distinct().ToList();
        if (ids.Count < 2)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["workIds"] = ["Give at least two works"],
            });
        }

        var result = await MergeAsync(db, currentUser.UserId, ids, req.MainWorkId, ct);
        // A merge by hand reports the pairs for the catalog (docs/duplicates.md, Votes).
        if (result is Ok<Response> ok)
        {
            await Votes.SyncAsync(db, currentUser.UserId, MergeKind.Work, ids, reported: true, votes.Value, ct);
        }
        return result;
    }

    // The merge itself, shared with Same on a possible duplicate (Features/Duplicates) and catalog merges
    // (Features/Catalog, catalogMergeId set). ids: at least two, distinct. Votes are cast by the callers.
    internal static async Task<IResult> MergeAsync(AppDoomscrollDbContext db, Guid userId, List<Guid> ids,
        Guid? mainWorkId, CancellationToken ct, Guid? catalogMergeId = null)
    {
        var given = await db.UserWorks
            .Where(uw => uw.UserId == userId && ids.Contains(uw.WorkId))
            .Select(uw => new { uw.WorkId, Key = uw.GroupId ?? uw.WorkId })
            .ToListAsync(ct);
        if (given.Count != ids.Count)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Work not found",
                detail: "Some of the works are not in your library.");
        }

        var keys = given.Select(g => g.Key).Distinct().ToList();
        if (keys.Count < 2)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Already merged",
                detail: "These works are already one work in your library.");
        }

        var members = await db.UserWorks
            .Where(uw => uw.UserId == userId && keys.Contains(uw.GroupId ?? uw.WorkId))
            .Select(uw => new { Entry = uw, uw.Work.PublishedAt })
            .ToListAsync(ct);

        var main = mainWorkId is { } mainId && members.Any(m => m.Entry.WorkId == mainId)
            ? members.First(m => m.Entry.WorkId == mainId)
            : LibraryGroups.PickMain(members, m => m.PublishedAt, m => m.Entry.AddedAt, m => m.Entry.WorkId);
        var groupId = main.Entry.WorkId;

        var log = new MergeLog
        {
            UserId = userId,
            Kind = MergeKind.Work,
            GroupId = groupId,
            CatalogMergeId = catalogMergeId,
            Items = members.Select(m => new MergeLogItem { ItemId = m.Entry.WorkId, PreviousGroupId = m.Entry.GroupId })
                .ToList(),
        };
        foreach (var m in members)
        {
            m.Entry.GroupId = m.Entry.WorkId == groupId ? null : groupId;
        }
        db.MergeLogs.Add(log);
        await db.SaveChangesAsync(ct);

        var conflict = members.Select(m => m.Entry.Status).Distinct().Count() > 1;
        return Results.Ok(new Response(log.Id, groupId, conflict));
    }
}
