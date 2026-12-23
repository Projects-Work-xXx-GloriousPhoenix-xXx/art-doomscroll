using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Merges;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Duplicates;

// The answer to a group of possible duplicates. Same: these are one, merged in my library (as POST /me/merges/…, so
// the merge can be undone). Apart: the others of the group; the pairs between them and the same ones become Not same
// and are never suggested again, while pairs among them stay to be asked. Nothing the same: every pair among the
// others is Not same. Reopen takes answers back (the page's Undo; a merge is undone first, DELETE /me/merges/{id}).
public static class AnswerDuplicate
{
    public const int MaxItems = 100;

    // Ids as GET /me/duplicates gives them: a merged work or artist by its main.
    public record Request(string? Kind, Guid[]? Same, Guid[]? Apart);
    public record MergeDto(Guid MergeId, Guid GroupId, bool Conflict);
    // Answered: the pairs answered now, for Reopen.
    public record Response(MergeDto? Merge, List<Guid> Answered);
    public record ReopenRequest(Guid[]? Ids);

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/me/duplicates/answer", Answer);
        app.MapPost("/me/duplicates/reopen", Reopen);
    }

    private static async Task<IResult> Answer(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var same = (req.Same ?? []).ToHashSet();
        var apart = (req.Apart ?? []).ToHashSet();
        var errors = new Dictionary<string, string[]>();
        if (req.Kind is not (MergeKind.Work or MergeKind.Artist)) errors.Add("kind", ["Work or Artist"]);
        if (same.Count == 1) errors.Add("same", ["Give at least two, or none"]);
        if (same.Count == 0 && apart.Count < 2) errors.Add("apart", ["Give at least two when none are the same"]);
        if (same.Overlaps(apart)) errors.Add("apart", ["An entry is either the same or apart"]);
        if (same.Count + apart.Count > MaxItems) errors.Add("same", [$"At most {MaxItems} entries at a time"]);
        if (errors.Count > 0) return Results.ValidationProblem(errors);
        var kind = req.Kind!;

        // Before the merge: it changes the groups the pairs are matched by.
        var pending = (await DuplicateScanner.PendingAsync(db, userId, ct)).Where(p => p.Row.Kind == kind).ToList();
        var yes = pending.Where(p => same.Contains(p.AGroup) && same.Contains(p.BGroup)).Select(p => p.Row).ToList();
        var no = pending.Where(p => same.Count == 0
                ? apart.Contains(p.AGroup) && apart.Contains(p.BGroup)
                : same.Contains(p.AGroup) && apart.Contains(p.BGroup) || apart.Contains(p.AGroup) && same.Contains(p.BGroup))
            .Select(p => p.Row).ToList();

        MergeDto? merge = null;
        if (same.Count > 0)
        {
            var result = kind == MergeKind.Work
                ? await MergeWorks.MergeAsync(db, userId, [.. same], null, ct)
                : await MergeArtists.MergeAsync(db, userId, [.. same], null, ct);
            merge = result switch
            {
                Ok<MergeWorks.Response> { Value: { } w } => new MergeDto(w.MergeId, w.GroupId, w.Conflict),
                Ok<MergeArtists.Response> { Value: { } a } => new MergeDto(a.MergeId, a.GroupId, a.Conflict),
                _ => null,
            };
            // Removed or merged elsewhere meanwhile: nothing is answered, the page loads the list again.
            if (merge is null) return result;
        }

        await DecideAsync(db, userId, yes, DuplicateDecision.Same, votes.Value, ct);
        await DecideAsync(db, userId, no, DuplicateDecision.NotSame, votes.Value, ct);
        return Results.Ok(new Response(merge, [.. yes.Concat(no).Select(s => s.Id)]));
    }

    private static async Task<IResult> Reopen(ReopenRequest req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var ids = (req.Ids ?? []).Distinct().ToList();
        var rows = await db.DuplicateSuggestions.AsNoTracking()
            .Where(s => s.UserId == userId && ids.Contains(s.Id) && s.Decision != null)
            .ToListAsync(ct);
        await DecideAsync(db, userId, rows, null, votes.Value, ct);
        return Results.NoContent();
    }

    // The decision on these pairs, and my votes on them in the catalog (null: both taken back).
    private static async Task DecideAsync(AppDoomscrollDbContext db, Guid userId, List<DuplicateSuggestion> rows,
        string? decision, VoteOptions votes, CancellationToken ct)
    {
        if (rows.Count == 0) return;
        var ids = rows.Select(r => r.Id).ToList();
        var now = decision is null ? (DateTime?)null : DateTime.UtcNow;
        await db.DuplicateSuggestions.Where(s => s.UserId == userId && ids.Contains(s.Id))
            .ExecuteUpdateAsync(u => u.SetProperty(s => s.Decision, decision).SetProperty(s => s.DecidedAt, now), ct);
        bool? vote = decision switch
        {
            DuplicateDecision.Same => true,
            DuplicateDecision.NotSame => false,
            _ => null,
        };
        foreach (var row in rows) await Votes.AnswerAsync(db, userId, row.Kind, row.AId, row.BId, vote, votes, ct);
    }
}
