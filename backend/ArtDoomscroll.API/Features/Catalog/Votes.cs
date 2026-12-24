using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Catalog;

// Votes on catalog pairs (docs/duplicates.md, Votes): what I do in my library is my vote. Merging is yes (a merge by
// hand also reports the pair), Not same is no; a split or an undo takes back the yes on what is apart again. After a
// change the pair is decided again: enough votes merge it in the catalog (CatalogMerger) or reject it. Splitting what
// the catalog merged is a "no" that sends the merged pair back to the moderators.
public static class Votes
{
    // At most this many entries of one merge are paired up (a merge of n entries is n(n-1)/2 pairs).
    private const int MaxItems = 12;

    // Brings my votes in line with my library for these entries: a yes for every two of them in one group of mine, and
    // no yes for two apart (a "no" stays). reported: the merge was by hand (Report duplicate).
    public static async Task SyncAsync(AppDoomscrollDbContext db, Guid userId, string kind, IReadOnlyCollection<Guid> ids,
        bool reported, VoteOptions options, CancellationToken ct)
    {
        var items = ids.Distinct().Take(MaxItems).ToList();
        if (items.Count < 2) return;
        var groups = kind == MergeKind.Work
            ? await db.UserWorks.Where(uw => uw.UserId == userId && items.Contains(uw.WorkId))
                .ToDictionaryAsync(uw => uw.WorkId, uw => uw.GroupId ?? uw.WorkId, ct)
            : await db.UserArtists.Where(ua => ua.UserId == userId && items.Contains(ua.ArtistId))
                .ToDictionaryAsync(ua => ua.ArtistId, ua => ua.GroupId ?? ua.ArtistId, ct);
        var catalog = await CatalogKeysAsync(db, kind, items, ct);

        var touched = new List<DuplicatePair>();
        for (var i = 0; i < items.Count; i++)
        for (var j = i + 1; j < items.Count; j++)
        {
            var (a, b) = Order(items[i], items[j]);
            if (!groups.TryGetValue(a, out var ga) || !groups.TryGetValue(b, out var gb)) continue;
            if (ga == gb)
            {
                // One work (artist) in the catalog already: nothing to vote on; a "no" I gave it before (a split) is
                // taken back, since I put them together again.
                if (catalog.GetValueOrDefault(a, a) == catalog.GetValueOrDefault(b, b))
                {
                    var no = await db.DuplicateVotes
                        .FirstOrDefaultAsync(v => v.UserId == userId && !v.Yes && v.Pair.Kind == kind && v.Pair.AId == a && v.Pair.BId == b, ct);
                    if (no is not null) db.DuplicateVotes.Remove(no);
                    continue;
                }
                touched.Add(await SetAsync(db, userId, kind, a, b, yes: true, reported, ct));
            }
            else if (catalog.GetValueOrDefault(a, a) == catalog.GetValueOrDefault(b, b))
            {
                // Apart in my library but one in the catalog: I disagree with the catalog merge. A "no" that brings
                // the merged pair back to the review queue (ModerationGroups.OpenAsync).
                touched.Add(await DisagreeAsync(db, userId, kind, a, b, ct));
            }
            else
            {
                var vote = await db.DuplicateVotes.Include(v => v.Pair)
                    .FirstOrDefaultAsync(v => v.UserId == userId && v.Yes && v.Pair.Kind == kind && v.Pair.AId == a && v.Pair.BId == b, ct);
                if (vote is null) continue;
                db.DuplicateVotes.Remove(vote);
                touched.Add(vote.Pair);
            }
        }
        await db.SaveChangesAsync(ct);
        await DecideAsync(db, touched, options, ct);
    }

    // My answer on one pair: yes, no, or null to take it back (a possible duplicate's Same, Not same, Undo).
    public static async Task AnswerAsync(AppDoomscrollDbContext db, Guid userId, string kind, Guid x, Guid y, bool? yes,
        VoteOptions options, CancellationToken ct)
    {
        var (a, b) = Order(x, y);
        DuplicatePair? pair;
        if (yes is { } answer)
        {
            pair = await SetAsync(db, userId, kind, a, b, answer, reported: false, ct);
        }
        else
        {
            var vote = await db.DuplicateVotes.Include(v => v.Pair)
                .FirstOrDefaultAsync(v => v.UserId == userId && v.Pair.Kind == kind && v.Pair.AId == a && v.Pair.BId == b, ct);
            if (vote is null) return;
            db.DuplicateVotes.Remove(vote);
            pair = vote.Pair;
        }
        await db.SaveChangesAsync(ct);
        await DecideAsync(db, [pair], options, ct);
    }

    // A "no" on two entries the catalog merged. The pair is marked merged (it is, in the catalog) with the catalog
    // merge that joined them, so the moderator's Undo merge undoes that one.
    private static async Task<DuplicatePair> DisagreeAsync(AppDoomscrollDbContext db, Guid userId, string kind, Guid a,
        Guid b, CancellationToken ct)
    {
        var pair = await SetAsync(db, userId, kind, a, b, yes: false, reported: false, ct);
        if (pair.State != PairState.Merged || pair.CatalogMergeId is null)
        {
            var merge = await db.CatalogMerges
                .Where(m => m.Kind == kind && m.UndoneAt == null
                    && m.Items.Any(i => i.ItemId == a) && m.Items.Any(i => i.ItemId == b))
                .OrderBy(m => m.CreatedAt)
                .FirstOrDefaultAsync(ct);
            pair.State = PairState.Merged;
            pair.CatalogMergeId = merge?.Id;
            pair.DecidedById ??= merge?.ById;
            pair.DecidedAt = merge?.CreatedAt ?? pair.DecidedAt ?? DateTime.UtcNow.AddSeconds(-1);
        }
        return pair;
    }

    private static async Task<DuplicatePair> SetAsync(AppDoomscrollDbContext db, Guid userId, string kind, Guid a, Guid b,
        bool yes, bool reported, CancellationToken ct)
    {
        var pair = db.DuplicatePairs.Local.FirstOrDefault(p => p.Kind == kind && p.AId == a && p.BId == b)
            ?? await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Kind == kind && p.AId == a && p.BId == b, ct);
        if (pair is null)
        {
            pair = new DuplicatePair { Kind = kind, AId = a, BId = b };
            db.DuplicatePairs.Add(pair);
        }
        if (yes && reported) pair.Reported = true;

        var vote = db.DuplicateVotes.Local.FirstOrDefault(v => v.PairId == pair.Id && v.UserId == userId)
            ?? await db.DuplicateVotes.FirstOrDefaultAsync(v => v.PairId == pair.Id && v.UserId == userId, ct);
        if (vote is null)
        {
            db.DuplicateVotes.Add(new DuplicateVote { PairId = pair.Id, UserId = userId, Yes = yes });
        }
        else if (vote.Yes != yes)
        {
            vote.Yes = yes;
            vote.CreatedAt = DateTime.UtcNow;
        }
        return pair;
    }

    // Decides the pairs again from their votes. Pairs a moderator decided, and merged ones, stay as they are; an
    // undecided pair left without votes is removed.
    public static async Task DecideAsync(AppDoomscrollDbContext db, IEnumerable<DuplicatePair> pairs, VoteOptions options,
        CancellationToken ct)
    {
        foreach (var pair in pairs.DistinctBy(p => p.Id))
        {
            if (pair.DecidedById is not null || pair.State == PairState.Merged) continue;
            var counts = await db.DuplicateVotes.Where(v => v.PairId == pair.Id)
                .GroupBy(v => v.Yes).Select(g => new { Yes = g.Key, Count = g.Count() }).ToListAsync(ct);
            var yes = counts.FirstOrDefault(c => c.Yes)?.Count ?? 0;
            var no = counts.FirstOrDefault(c => !c.Yes)?.Count ?? 0;
            // Every vote taken back (a split, an undo): nobody says anything about the pair any more.
            if (yes + no == 0)
            {
                db.DuplicatePairs.Remove(pair);
                await db.SaveChangesAsync(ct);
                continue;
            }
            var state = options.Decide(pair.Kind, yes, no);
            if (state == PairState.Merged)
            {
                await CatalogMerger.MergeAsync(db, pair, byId: null, ct);
            }
            else if (state != pair.State)
            {
                pair.State = state;
                pair.DecidedAt = state == PairState.Rejected ? DateTime.UtcNow : null;
                await db.SaveChangesAsync(ct);
            }
        }
    }

    // Each entry's catalog group: CatalogGroupId ?? Id.
    public static Task<Dictionary<Guid, Guid>> CatalogKeysAsync(AppDoomscrollDbContext db, string kind,
        IReadOnlyCollection<Guid> ids, CancellationToken ct) =>
        kind == MergeKind.Work
            ? db.Works.Where(w => ids.Contains(w.Id)).ToDictionaryAsync(w => w.Id, w => w.CatalogGroupId ?? w.Id, ct)
            : db.Artists.Where(a => ids.Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.CatalogGroupId ?? a.Id, ct);

    public static (Guid, Guid) Order(Guid x, Guid y) => x.CompareTo(y) < 0 ? (x, y) : (y, x);
}
