using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Moderation;

// A moderator's decision on a catalog pair overrides the votes and is logged with them (docs/duplicates.md). Merge:
// merged in the catalog and in every library holding both. Reject: not the same, never merged by votes. Undo: a
// merged pair is unmerged everywhere and becomes rejected. Reopen: a rejected pair goes back to the votes. Keep: a
// merged pair someone disagreed with stays merged.
public static class DecidePair
{
    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/moderation/pairs/{id:guid}/merge", Merge).RequireRole(Role.Moderator);
        app.MapPost("/moderation/pairs/{id:guid}/reject", Reject).RequireRole(Role.Moderator);
        app.MapPost("/moderation/pairs/{id:guid}/undo", Undo).RequireRole(Role.Moderator);
        app.MapPost("/moderation/pairs/{id:guid}/reopen", Reopen).RequireRole(Role.Moderator);
        app.MapPost("/moderation/pairs/{id:guid}/keep", Keep).RequireRole(Role.Moderator);
    }

    private static async Task<IResult> Merge(Guid id, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pair is null) return NotFound(id);
        if (pair.State == PairState.Merged) return Conflict("Merged already", "This pair is merged already.");
        await CatalogMerger.MergeAsync(db, pair, me.UserId, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Reject(Guid id, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pair is null) return NotFound(id);
        if (pair.State == PairState.Merged) return Conflict("Merged", "This pair is merged: undo the merge instead.");
        pair.State = PairState.Rejected;
        pair.DecidedAt = DateTime.UtcNow;
        pair.DecidedById = me.UserId;
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Undo(Guid id, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pair is null) return NotFound(id);
        if (pair.State != PairState.Merged) return Conflict("Not merged", "Only a merged pair can be undone.");
        await CatalogMerger.UndoAsync(db, pair, me.UserId, ct);
        return Results.NoContent();
    }

    // A merged pair someone disagreed with since: stays merged, decided again by this moderator (out of the queue
    // until a newer "no").
    private static async Task<IResult> Keep(Guid id, AppDoomscrollDbContext db, ICurrentUser me, CancellationToken ct)
    {
        var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pair is null) return NotFound(id);
        if (pair.State != PairState.Merged) return Conflict("Not merged", "Only a merged pair can be kept.");
        pair.DecidedAt = DateTime.UtcNow;
        pair.DecidedById = me.UserId;
        await db.SaveChangesAsync(ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Reopen(Guid id, AppDoomscrollDbContext db, IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var pair = await db.DuplicatePairs.FirstOrDefaultAsync(p => p.Id == id, ct);
        if (pair is null) return NotFound(id);
        if (pair.State != PairState.Rejected) return Conflict("Not rejected", "Only a rejected pair can be reopened.");
        pair.State = PairState.Open;
        pair.DecidedAt = null;
        pair.DecidedById = null;
        await db.SaveChangesAsync(ct);
        // The votes decide it again at once: enough of them merge it.
        await Votes.DecideAsync(db, [pair], votes.Value, ct);
        return Results.NoContent();
    }

    private static IResult NotFound(Guid id) => Results.Problem(statusCode: StatusCodes.Status404NotFound,
        title: "Pair not found", detail: $"Pair '{id}' was not found.");

    private static IResult Conflict(string title, string detail) =>
        Results.Problem(statusCode: StatusCodes.Status409Conflict, title: title, detail: detail);
}
