using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Merges;

// Undoes a merge or a split of my library: every entry still there goes back to the group it was in before. Entries
// removed since stay removed; a group whose old main is gone gets a new one.
public static class UndoMerge
{
    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/me/merges/{id:guid}", Handle);
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser,
        CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var log = await db.MergeLogs.FirstOrDefaultAsync(m => m.Id == id && m.UserId == userId, ct);
        if (log is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Merge not found",
                detail: $"Merge '{id}' was not found.");
        }
        if (log.UndoneAt is not null)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Already undone",
                detail: "This merge was undone already.");
        }

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var previous = log.Items.ToDictionary(i => i.ItemId, i => i.PreviousGroupId);
        var itemIds = previous.Keys.ToList();
        List<Guid> gone;
        if (MergeKind.IsWork(log.Kind))
        {
            var entries = await db.UserWorks.Where(uw => uw.UserId == userId && itemIds.Contains(uw.WorkId)).ToListAsync(ct);
            foreach (var e in entries) e.GroupId = previous[e.WorkId];
            gone = itemIds.Except(entries.Select(e => e.WorkId)).ToList();
            log.UndoneAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await LibraryGroups.RepairWorkGroupsAsync(db, userId, gone, ct);
        }
        else
        {
            var entries = await db.UserArtists.Where(ua => ua.UserId == userId && itemIds.Contains(ua.ArtistId)).ToListAsync(ct);
            foreach (var e in entries) e.GroupId = previous[e.ArtistId];
            gone = itemIds.Except(entries.Select(e => e.ArtistId)).ToList();
            log.UndoneAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await LibraryGroups.RepairArtistGroupsAsync(db, userId, gone, ct);
        }
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }
}
