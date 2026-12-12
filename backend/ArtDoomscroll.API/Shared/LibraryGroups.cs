using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Shared;

// Groups of library entries (docs/duplicates.md): merged entries share GroupId, the id of the group's main entry;
// the main itself has GroupId null (or its own id). An entry's group is `GroupId ?? WorkId` (`?? ArtistId`).
// Write that expression inline in queries: EF translates it to COALESCE.
public static class LibraryGroups
{
    // The main of a merged group: the earliest published source; without dates the earliest saved one.
    public static T PickMain<T>(IEnumerable<T> entries, Func<T, DateTime?> publishedAt, Func<T, DateTime> addedAt,
        Func<T, Guid> id) =>
        entries
            .OrderBy(e => publishedAt(e) is null)
            .ThenBy(e => publishedAt(e))
            .ThenBy(addedAt)
            .ThenBy(id)
            .First();

    // After entries were removed from my library: groups whose main was removed get a new main from their remaining
    // entries; a group left with one entry becomes an ordinary entry again. Call after SaveChanges, in the same
    // transaction.
    public static async Task RepairWorkGroupsAsync(AppDoomscrollDbContext db, Guid userId,
        IReadOnlyCollection<Guid> removedWorkIds, CancellationToken ct)
    {
        if (removedWorkIds.Count == 0) return;
        var orphans = await db.UserWorks
            .Where(uw => uw.UserId == userId && uw.GroupId != null && removedWorkIds.Contains(uw.GroupId.Value))
            .Select(uw => new { Entry = uw, uw.Work.PublishedAt })
            .ToListAsync(ct);

        foreach (var group in orphans.GroupBy(o => o.Entry.GroupId))
        {
            var main = PickMain(group, o => o.PublishedAt, o => o.Entry.AddedAt, o => o.Entry.WorkId);
            var single = group.Count() == 1;
            foreach (var o in group)
            {
                o.Entry.GroupId = single || o.Entry.WorkId == main.Entry.WorkId ? null : main.Entry.WorkId;
            }
        }
        await db.SaveChangesAsync(ct);
    }

    // As RepairWorkGroupsAsync, for artists.
    public static async Task RepairArtistGroupsAsync(AppDoomscrollDbContext db, Guid userId,
        IReadOnlyCollection<Guid> removedArtistIds, CancellationToken ct)
    {
        if (removedArtistIds.Count == 0) return;
        var orphans = await db.UserArtists
            .Where(ua => ua.UserId == userId && ua.GroupId != null && removedArtistIds.Contains(ua.GroupId.Value))
            .ToListAsync(ct);

        foreach (var group in orphans.GroupBy(o => o.GroupId))
        {
            var main = group.OrderBy(o => o.AddedAt).ThenBy(o => o.ArtistId).First();
            var single = group.Count() == 1;
            foreach (var o in group)
            {
                o.GroupId = single || o.ArtistId == main.ArtistId ? null : main.ArtistId;
            }
        }
        await db.SaveChangesAsync(ct);
    }
}
