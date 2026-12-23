using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Merges;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Catalog;

// Merges and unmerges in the shared catalog (docs/duplicates.md, step 2). A merge joins the catalog groups of its pairs
// (one pair by the votes, several by a moderator) into one (the main: the earliest posted work, the earliest added
// artist) and then, in every library holding works (artists) of more than one, merges them there too, unless that user
// voted "not the same" on any two of them. Logged as a CatalogMerge with the
// library merges it made, so a moderator can undo it all.
public static class CatalogMerger
{
    public static Task MergeAsync(AppDoomscrollDbContext db, DuplicatePair pair, Guid? byId, CancellationToken ct) =>
        MergeAsync(db, [pair], byId, ct);

    // Pairs of one kind that are all the same: one catalog merge, one undo.
    public static async Task MergeAsync(AppDoomscrollDbContext db, List<DuplicatePair> pairs, Guid? byId, CancellationToken ct)
    {
        var own = db.Database.CurrentTransaction is null;
        await using var transaction = own ? await db.Database.BeginTransactionAsync(ct) : null;

        var ids = pairs.SelectMany(p => new[] { p.AId, p.BId }).Distinct().ToList();
        var known = await Votes.CatalogKeysAsync(db, pairs[0].Kind, ids, ct);
        var keys = ids.Select(id => known.GetValueOrDefault(id, id)).Distinct().ToArray();
        CatalogMerge? merge = null;
        if (keys.Length > 1)
        {
            merge = pairs[0].Kind == MergeKind.Work
                ? await JoinWorksAsync(db, pairs[0], keys, byId, ct)
                : await JoinArtistsAsync(db, pairs[0], keys, byId, ct);
        }

        var now = DateTime.UtcNow;
        foreach (var pair in pairs)
        {
            pair.State = PairState.Merged;
            pair.DecidedAt = now;
            pair.DecidedById = byId;
            pair.CatalogMergeId = merge?.Id ?? pair.CatalogMergeId;
        }
        await db.SaveChangesAsync(ct);

        if (merge is not null) await MergeLibrariesAsync(db, merge, ct);
        if (transaction is not null) await transaction.CommitAsync(ct);
    }

    // The other merged pairs of the merges behind these pairs.
    public static Task<List<DuplicatePair>> SiblingsAsync(AppDoomscrollDbContext db, List<DuplicatePair> pairs, CancellationToken ct)
    {
        var ids = pairs.Select(p => p.Id).ToList();
        var merges = pairs.Select(p => p.CatalogMergeId).OfType<Guid>().Distinct().ToList();
        return db.DuplicatePairs.Where(p => p.State == PairState.Merged && p.CatalogMergeId != null
            && merges.Contains(p.CatalogMergeId.Value) && !ids.Contains(p.Id)).ToListAsync(ct);
    }

    // Undoes the pairs' catalog merges, the newest first, and the library merges they made (those not undone already);
    // the pairs become Rejected by this moderator. What happens to the merges' other pairs is up to the caller.
    public static async Task UndoAsync(AppDoomscrollDbContext db, List<DuplicatePair> pairs, Guid byId, CancellationToken ct)
    {
        var own = db.Database.CurrentTransaction is null;
        await using var transaction = own ? await db.Database.BeginTransactionAsync(ct) : null;
        var mergeIds = pairs.Select(p => p.CatalogMergeId).OfType<Guid>().Distinct().ToList();
        var merges = await db.CatalogMerges.Where(m => mergeIds.Contains(m.Id) && m.UndoneAt == null)
            .OrderByDescending(m => m.CreatedAt).ToListAsync(ct);
        foreach (var merge in merges)
        {
            var previous = merge.Items.ToDictionary(i => i.ItemId, i => i.PreviousGroupId);
            var ids = previous.Keys.ToList();
            if (merge.Kind == MergeKind.Work)
            {
                foreach (var w in await db.Works.Where(w => ids.Contains(w.Id)).ToListAsync(ct)) w.CatalogGroupId = previous[w.Id];
            }
            else
            {
                foreach (var a in await db.Artists.Where(a => ids.Contains(a.Id)).ToListAsync(ct)) a.CatalogGroupId = previous[a.Id];
            }
            merge.UndoneAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);

            var logs = await db.MergeLogs.Where(l => l.CatalogMergeId == merge.Id && l.UndoneAt == null).ToListAsync(ct);
            foreach (var log in logs) await UndoMerge.UndoAsync(db, log, ct);
        }

        var now = DateTime.UtcNow;
        foreach (var pair in pairs)
        {
            pair.State = PairState.Rejected;
            pair.DecidedAt = now;
            pair.DecidedById = byId;
            pair.CatalogMergeId = null;
        }
        await db.SaveChangesAsync(ct);
        if (transaction is not null) await transaction.CommitAsync(ct);
    }

    private static async Task<CatalogMerge> JoinWorksAsync(AppDoomscrollDbContext db, DuplicatePair pair, Guid[] keys,
        Guid? byId, CancellationToken ct)
    {
        var members = await db.Works.Where(w => keys.Contains(w.CatalogGroupId ?? w.Id)).ToListAsync(ct);
        var main = LibraryGroups.PickMain(members, w => w.PublishedAt, w => w.CreatedAt, w => w.Id).Id;
        var merge = new CatalogMerge
        {
            Kind = MergeKind.Work, PairId = pair.Id, GroupId = main, ById = byId,
            Items = members.Select(w => new MergeLogItem { ItemId = w.Id, PreviousGroupId = w.CatalogGroupId }).ToList(),
        };
        foreach (var w in members) w.CatalogGroupId = w.Id == main ? null : main;
        db.CatalogMerges.Add(merge);
        return merge;
    }

    private static async Task<CatalogMerge> JoinArtistsAsync(AppDoomscrollDbContext db, DuplicatePair pair, Guid[] keys,
        Guid? byId, CancellationToken ct)
    {
        var members = await db.Artists.Where(a => keys.Contains(a.CatalogGroupId ?? a.Id)).ToListAsync(ct);
        var main = members.OrderBy(a => a.CreatedAt).ThenBy(a => a.Id).First().Id;
        var merge = new CatalogMerge
        {
            Kind = MergeKind.Artist, PairId = pair.Id, GroupId = main, ById = byId,
            Items = members.Select(a => new MergeLogItem { ItemId = a.Id, PreviousGroupId = a.CatalogGroupId }).ToList(),
        };
        foreach (var a in members) a.CatalogGroupId = a.Id == main ? null : main;
        db.CatalogMerges.Add(merge);
        return merge;
    }

    // Every library with entries in two or more of its own groups among the catalog group's members: merged there.
    private static async Task MergeLibrariesAsync(AppDoomscrollDbContext db, CatalogMerge merge,
        CancellationToken ct)
    {
        var members = merge.Items.Select(i => i.ItemId).ToList();
        var refused = await db.DuplicateVotes
            .Where(v => !v.Yes && v.Pair.Kind == merge.Kind && members.Contains(v.Pair.AId) && members.Contains(v.Pair.BId))
            .Select(v => v.UserId).Distinct().ToListAsync(ct);
        var entries = merge.Kind == MergeKind.Work
            ? await db.UserWorks.Where(uw => members.Contains(uw.WorkId))
                .Select(uw => new { uw.UserId, Id = uw.WorkId, Group = uw.GroupId ?? uw.WorkId }).ToListAsync(ct)
            : (await db.UserArtists.Where(ua => members.Contains(ua.ArtistId))
                .Select(ua => new { ua.UserId, Id = ua.ArtistId, Group = ua.GroupId ?? ua.ArtistId }).ToListAsync(ct));

        foreach (var user in entries.GroupBy(e => e.UserId))
        {
            if (refused.Contains(user.Key)) continue;
            var ids = user.GroupBy(e => e.Group).Select(g => g.First().Id).ToList();
            if (ids.Count < 2) continue;
            _ = merge.Kind == MergeKind.Work
                ? await MergeWorks.MergeAsync(db, user.Key, ids, null, ct, merge.Id)
                : await MergeArtists.MergeAsync(db, user.Key, ids, null, ct, merge.Id);
        }
    }
}
