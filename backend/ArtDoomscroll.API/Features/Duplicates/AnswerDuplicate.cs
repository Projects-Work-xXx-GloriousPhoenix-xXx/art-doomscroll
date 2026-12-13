using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.Extensions.Options;
using ArtDoomscroll.API.Features.Merges;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Duplicates;

// The answers to a possible duplicate: Same merges the two in my library (as POST /me/merges/…, so the merge can be
// undone), Not same is remembered and the pair is never suggested again. Reopen takes the answer back (the page's
// Undo; a merge is undone separately with DELETE /me/merges/{id}).
public static class AnswerDuplicate
{
    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/me/duplicates/{id:guid}/same", Same);
        app.MapPost("/me/duplicates/{id:guid}/not-same", NotSame);
        app.MapDelete("/me/duplicates/{id:guid}/answer", Reopen);
    }

    private static async Task<IResult> Same(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, IOptions<VoteOptions> votes,
        CancellationToken ct)
    {
        var s = await FindAsync(db, currentUser.UserId, id, ct);
        if (s is null) return NotFound(id);

        var result = s.Kind == MergeKind.Work
            ? await MergeWorks.MergeAsync(db, currentUser.UserId, [s.AId, s.BId], null, ct)
            : await MergeArtists.MergeAsync(db, currentUser.UserId, [s.AId, s.BId], null, ct);
        // Merged, or merged already some other way: the answer is Same either way.
        if (result is Ok<MergeWorks.Response> or Ok<MergeArtists.Response> or ProblemHttpResult { StatusCode: 409 })
        {
            s.Decision = DuplicateDecision.Same;
            s.DecidedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
            await Votes.AnswerAsync(db, currentUser.UserId, s.Kind, s.AId, s.BId, yes: true, votes.Value, ct);
        }
        return result;
    }

    private static async Task<IResult> NotSame(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, IOptions<VoteOptions> votes,
        CancellationToken ct)
    {
        var s = await FindAsync(db, currentUser.UserId, id, ct);
        if (s is null) return NotFound(id);
        s.Decision = DuplicateDecision.NotSame;
        s.DecidedAt = DateTime.UtcNow;
        await db.SaveChangesAsync(ct);
        await Votes.AnswerAsync(db, currentUser.UserId, s.Kind, s.AId, s.BId, yes: false, votes.Value, ct);
        return Results.NoContent();
    }

    private static async Task<IResult> Reopen(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, IOptions<VoteOptions> votes,
        CancellationToken ct)
    {
        var s = await FindAsync(db, currentUser.UserId, id, ct);
        if (s is null) return NotFound(id);
        s.Decision = null;
        s.DecidedAt = null;
        await db.SaveChangesAsync(ct);
        await Votes.AnswerAsync(db, currentUser.UserId, s.Kind, s.AId, s.BId, yes: null, votes.Value, ct);
        return Results.NoContent();
    }

    private static Task<DuplicateSuggestion?> FindAsync(AppDoomscrollDbContext db, Guid userId, Guid id, CancellationToken ct) =>
        db.DuplicateSuggestions.FirstOrDefaultAsync(s => s.Id == id && s.UserId == userId, ct);

    private static IResult NotFound(Guid id) => Results.Problem(statusCode: StatusCodes.Status404NotFound,
        title: "Suggestion not found", detail: $"Possible duplicate '{id}' was not found.");
}
