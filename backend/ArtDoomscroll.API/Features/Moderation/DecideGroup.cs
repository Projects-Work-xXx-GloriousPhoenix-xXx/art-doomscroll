using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Moderation;

// A moderator's decision overrides the votes and is logged with the pairs (docs/duplicates.md). Decide: the same ones
// are merged in the catalog and in every library holding more than one of them, as one catalog merge; their pairs with
// the others of the group are rejected (nothing the same: every pair among the others). Undo: merged pairs are
// unmerged everywhere and rejected. Reopen: the decision is taken back (a merge undone first) and the votes count
// again. Keep: a merge someone disagreed with stays.
public static class DecideGroup
{
    public const int MaxItems = 100;

    // Ids as GET /moderation/groups gives them: the main of each catalog group.
    public record Request(string? Kind, Guid[]? Same, Guid[]? Apart);
    // The pairs decided, for Reopen (the page's Undo).
    public record Response(List<Guid> Decided);
    public record PairsRequest(Guid[]? Ids);

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/moderation/decide", Decide).RequireRole(Role.Moderator);
        app.MapPost("/moderation/undo", Undo).RequireRole(Role.Moderator);
        app.MapPost("/moderation/reopen", Reopen).RequireRole(Role.Moderator);
        app.MapPost("/moderation/keep", Keep).RequireRole(Role.Moderator);
    }

    private static async Task<IResult> Decide(Request req, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var same = (req.Same ?? []).ToHashSet();
        var apart = (req.Apart ?? []).ToHashSet();
        var errors = new Dictionary<string, string[]>();
        if (req.Kind is not (MergeKind.Work or MergeKind.Artist)) errors.Add("kind", ["Work or Artist"]);
        if (same.Count == 1) errors.Add("same", ["Give at least two, or none"]);
        if (same.Count == 0 && apart.Count < 2) errors.Add("apart", ["Give at least two when none are the same"]);
        if (same.Overlaps(apart)) errors["apart"] = ["An entry is either the same or apart"];
        if (same.Count + apart.Count > MaxItems) errors["same"] = [$"At most {MaxItems} entries at a time"];
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        var kind = req.Kind!;

        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var keys = await Votes.CatalogKeysAsync(db, kind, [.. same, .. apart], ct);
        if (keys.Count < same.Count + apart.Count || keys.Any(k => k.Key != k.Value))
        {
            return Conflict("Changed meanwhile", "Some of these were merged or removed meanwhile: load the list again.");
        }

        var undecided = (await ModerationGroups.UndecidedAsync(db, ct)).Where(r => r.Pair.Kind == kind).ToList();
        var rejectIds = undecided.Where(r => same.Count == 0
                ? apart.Contains(r.A) && apart.Contains(r.B)
                : same.Contains(r.A) && apart.Contains(r.B) || apart.Contains(r.A) && same.Contains(r.B))
            .Select(r => r.Pair.Id).ToList();
        if (same.Count == 0 && rejectIds.Count == 0) return Conflict("Decided already", "These pairs were decided meanwhile: load the list again.");

        var merged = same.Count > 0 ? await PairsAmongAsync(db, kind, same, ct) : [];
        if (merged.Count > 0) await CatalogMerger.MergeAsync(db, merged, me.UserId, ct);

        var rejected = await db.DuplicatePairs.Where(p => rejectIds.Contains(p.Id)).ToListAsync(ct);
        // One time for all of them: that makes them one group under Decided.
        var now = DateTime.UtcNow;
        foreach (var pair in rejected) Stamp(pair, PairState.Rejected, now, me.UserId);
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
        return Results.Ok(new Response([.. merged.Concat(rejected).Select(p => p.Id)]));
    }

    // The pairs a merge of these catalog groups decides: every one between their works (artists), rejected ones too,
    // and a new one for an entry without any (ticked together, though nobody voted on that pair).
    private static async Task<List<DuplicatePair>> PairsAmongAsync(AppDoomscrollDbContext db, string kind, HashSet<Guid> keys, CancellationToken ct)
    {
        var members = kind == MergeKind.Work
            ? await db.Works.Where(w => keys.Contains(w.CatalogGroupId ?? w.Id)).ToDictionaryAsync(w => w.Id, w => w.CatalogGroupId ?? w.Id, ct)
            : await db.Artists.Where(a => keys.Contains(a.CatalogGroupId ?? a.Id)).ToDictionaryAsync(a => a.Id, a => a.CatalogGroupId ?? a.Id, ct);
        var ids = members.Keys.ToList();
        var pairs = await db.DuplicatePairs
            .Where(p => p.Kind == kind && p.State != PairState.Merged && ids.Contains(p.AId) && ids.Contains(p.BId))
            .ToListAsync(ct);
        var covered = pairs.Where(p => members[p.AId] != members[p.BId])
            .SelectMany(p => new[] { members[p.AId], members[p.BId] }).ToHashSet();
        foreach (var key in keys)
        {
            if (covered.Contains(key)) continue;
            var other = keys.First(k => k != key);
            var (a, b) = Votes.Order(key, other);
            var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Kind == kind && p.AId == a && p.BId == b, ct);
            if (pair is null) db.DuplicatePairs.Add(pair = new DuplicatePair { Kind = kind, AId = a, BId = b });
            pairs.Add(pair);
            covered.Add(key);
            covered.Add(other);
        }
        return pairs;
    }

    private static async Task<IResult> Undo(PairsRequest req, AppDoomscrollDbContext db, ICurrentUser me,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var pairs = await LoadAsync(db, req, ct);
        if (pairs.Count == 0) return NotFound();
        if (pairs.Any(p => p.State != PairState.Merged)) return Conflict("Not merged", "Only merged pairs can be undone.");
        await UndoMergesAsync(db, pairs, me.UserId, votes.Value, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Reopen(PairsRequest req, AppDoomscrollDbContext db, ICurrentUser me,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var pairs = await LoadAsync(db, req, ct);
        if (pairs.Count == 0) return NotFound();
        if (pairs.Any(p => p.State is not (PairState.Merged or PairState.Rejected))) return Conflict("Not decided", "Only decided pairs can be reopened.");
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var merged = pairs.Where(p => p.State == PairState.Merged).ToList();
        if (merged.Count > 0) await UndoMergesAsync(db, merged, me.UserId, votes.Value, ct);
        await OpenAsync(db, pairs, votes.Value, ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }

    // Out of the queue until a newer "no". The other pairs of the same merge are stamped too: one group under Decided.
    private static async Task<IResult> Keep(PairsRequest req, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var pairs = await LoadAsync(db, req, ct);
        if (pairs.Count == 0) return NotFound();
        if (pairs.Any(p => p.State != PairState.Merged)) return Conflict("Not merged", "Only merged pairs can be kept.");
        var now = DateTime.UtcNow;
        foreach (var pair in pairs.Concat(await CatalogMerger.SiblingsAsync(db, pairs, ct))) Stamp(pair, PairState.Merged, now, me.UserId);
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    // The merges behind these pairs undone. Other pairs of those merges were not judged now: back to the votes.
    private static async Task UndoMergesAsync(AppDoomscrollDbContext db, List<DuplicatePair> pairs, Guid byId, VoteOptions votes, CancellationToken ct)
    {
        var siblings = await CatalogMerger.SiblingsAsync(db, pairs, ct);
        await CatalogMerger.UndoAsync(db, pairs, byId, ct);
        await OpenAsync(db, siblings, votes, ct);
    }

    // The votes decide them again at once: enough of them merge a pair, none at all remove it.
    private static async Task OpenAsync(AppDoomscrollDbContext db, List<DuplicatePair> pairs, VoteOptions votes, CancellationToken ct)
    {
        foreach (var pair in pairs)
        {
            Stamp(pair, PairState.Open, null, null);
            pair.CatalogMergeId = null;
        }
        await db.SaveChangesAsync(ct);
        await Votes.DecideAsync(db, pairs, votes, ct);
    }

    private static void Stamp(DuplicatePair pair, string state, DateTime? at, Guid? byId)
    {
        pair.State = state;
        pair.DecidedAt = at;
        pair.DecidedById = byId;
    }

    private static Task<List<DuplicatePair>> LoadAsync(AppDoomscrollDbContext db, PairsRequest req, CancellationToken ct)
    {
        var ids = (req.Ids ?? []).Distinct().ToList();
        return db.DuplicatePairs.Where(p => ids.Contains(p.Id)).ToListAsync(ct);
    }

    private static IResult NotFound() => Results.Problem(statusCode: StatusCodes.Status404NotFound,
        title: "Pairs not found", detail: "None of these pairs exist.");

    private static IResult Conflict(string title, string detail) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: title, detail: detail);
}
