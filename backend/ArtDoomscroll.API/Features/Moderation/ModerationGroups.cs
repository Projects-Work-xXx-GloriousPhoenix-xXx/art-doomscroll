using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Duplicates;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Moderation;

// Catalog pairs put together for a moderator (docs/duplicates.md, step 2, Moderation), so three copies of a work are one
// question. Undecided pairs are joined by catalog group (what is merged already is one item) through pairs someone
// called the same; a pair with only "not the same" does not pull another work into a group, but is shown in the group
// that holds both. Merged pairs someone disagreed with since are joined by the catalog merge they came from.
public static class ModerationGroups
{
    // A and B: the catalog groups (their main ids) of an undecided pair; the pair's own ids otherwise.
    // Disputes: a "no" newer than the decision.
    public record Row(DuplicatePair Pair, int Yes, int No, bool Disputes, Guid A, Guid B);

    public static async Task<List<Row>> RowsAsync(IQueryable<DuplicatePair> pairs, CancellationToken ct) =>
        (await pairs.AsNoTracking()
            .Select(p => new { Pair = p, Yes = p.Votes.Count(v => v.Yes), No = p.Votes.Count(v => !v.Yes),
                Disputes = p.Votes.Any(v => !v.Yes && v.CreatedAt > p.DecidedAt) })
            .ToListAsync(ct))
        .Select(x => new Row(x.Pair, x.Yes, x.No, x.Disputes, x.Pair.AId, x.Pair.BId)).ToList();

    // Pairs waiting for a decision. Left out: both sides became one in the catalog through other pairs.
    public static async Task<List<Row>> UndecidedAsync(AppDoomscrollDbContext db, CancellationToken ct)
    {
        var rows = await RowsAsync(db.DuplicatePairs
            .Where(p => (p.State == PairState.Open || p.State == PairState.Disputed) && p.Votes.Any()), ct);
        var result = new List<Row>();
        foreach (var kind in rows.GroupBy(r => r.Pair.Kind))
        {
            var ids = kind.SelectMany(r => new[] { r.A, r.B }).Distinct().ToList();
            var keys = await Votes.CatalogKeysAsync(db, kind.Key, ids, ct);
            result.AddRange(kind.Select(r => r with { A = keys.GetValueOrDefault(r.A, r.A), B = keys.GetValueOrDefault(r.B, r.B) })
                .Where(r => r.A != r.B));
        }
        return result;
    }

    // The review queue (reported or disputed pairs in the group, and merges disputed since), or the groups still waiting
    // for votes. Artists first (few and small on the page, they would be lost below the works), then reported, then by votes.
    public static async Task<List<List<Row>>> OpenAsync(AppDoomscrollDbContext db, bool queue, CancellationToken ct)
    {
        var groups = Join(await UndecidedAsync(db, ct)).Where(g => g.Any(NeedsReview) == queue).ToList();
        if (queue)
        {
            // A "no" newer than the decision: someone split what the catalog merged. Until Keep merged or Undo merge.
            var disputed = await RowsAsync(db.DuplicatePairs.Where(p => p.State == PairState.Merged
                && p.Votes.Any(v => !v.Yes && v.CreatedAt > p.DecidedAt)), ct);
            groups.AddRange(disputed.GroupBy(r => r.Pair.CatalogMergeId ?? r.Pair.Id).Select(g => g.ToList()));
        }
        return [.. groups
            .OrderByDescending(g => g[0].Pair.Kind == MergeKind.Artist)
            .ThenByDescending(g => g.Any(r => r.Pair.Reported))
            .ThenByDescending(g => g.Max(r => r.Yes + r.No))
            .ThenBy(g => g.Min(r => r.Pair.CreatedAt))
            .ThenBy(g => g.Min(r => r.Pair.Id))];
    }

    // Reported pairs only while someone still says "same" (a split takes the yes back).
    private static bool NeedsReview(Row r) => r.Pair.State == PairState.Disputed || r.Pair.Reported && r.Yes > 0;

    private static List<List<Row>> Join(List<Row> rows)
    {
        var groups = DuplicateGroups.Of(rows.Where(r => r.Yes > 0).ToList(), r => (r.A, r.B));
        var groupOf = new Dictionary<Guid, List<Row>>();
        foreach (var g in groups)
        foreach (var r in g)
        {
            groupOf[r.A] = g;
            groupOf[r.B] = g;
        }
        var apart = new List<Row>();
        foreach (var r in rows.Where(r => r.Yes == 0))
        {
            if (groupOf.TryGetValue(r.A, out var g) && groupOf.TryGetValue(r.B, out var other) && g == other) g.Add(r);
            else apart.Add(r);
        }
        groups.AddRange(apart.GroupBy(r => Votes.Order(r.A, r.B)).Select(g => g.ToList()));
        return groups;
    }
}
