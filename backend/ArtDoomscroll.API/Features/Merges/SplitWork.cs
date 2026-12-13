using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.Extensions.Options;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Merges;

// Takes one source out of a merged work of my library (docs/duplicates.md): it becomes a work of its own again, with
// its status. If it was the main, the rest of the group gets a new main; one entry left is no group. Logged like a
// merge, so DELETE /me/merges/{id} puts it back.
public static class SplitWork
{
    public record Response(Guid MergeId);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/works/{id:guid}/split", Handle);
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var entry = await db.UserWorks.FirstOrDefaultAsync(uw => uw.UserId == userId && uw.WorkId == id, ct);
        if (entry is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Work not found",
                detail: $"Work '{id}' was not found in your library.");
        }

        var key = entry.GroupId ?? entry.WorkId;
        var members = await db.UserWorks
            .Where(uw => uw.UserId == userId && (uw.GroupId ?? uw.WorkId) == key)
            .Select(uw => new { Entry = uw, uw.Work.PublishedAt })
            .ToListAsync(ct);
        if (members.Count < 2)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Not merged",
                detail: "This work is not merged with another one.");
        }

        var log = new MergeLog
        {
            UserId = userId,
            Kind = MergeKind.WorkSplit,
            GroupId = id,
            Items = members.Select(m => new MergeLogItem { ItemId = m.Entry.WorkId, PreviousGroupId = m.Entry.GroupId })
                .ToList(),
        };

        entry.GroupId = null;
        var rest = members.Where(m => m.Entry.WorkId != id).ToList();
        // The main went out: the earliest posted of the rest is the new one.
        var main = entry.WorkId == key
            ? LibraryGroups.PickMain(rest, m => m.PublishedAt, m => m.Entry.AddedAt, m => m.Entry.WorkId).Entry.WorkId
            : key;
        foreach (var m in rest)
        {
            m.Entry.GroupId = rest.Count == 1 || m.Entry.WorkId == main ? null : main;
        }

        db.MergeLogs.Add(log);
        await db.SaveChangesAsync(ct);
        // Apart again: my yes on these pairs is taken back.
        await Votes.SyncAsync(db, userId, MergeKind.Work, log.Items.Select(i => i.ItemId).ToList(), reported: false,
            votes.Value, ct);
        return Results.Ok(new Response(log.Id));
    }
}
