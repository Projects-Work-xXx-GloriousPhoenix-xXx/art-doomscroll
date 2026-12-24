using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Images;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using static ArtDoomscroll.API.Features.Works.ListWorks;

namespace ArtDoomscroll.API.Features.Duplicates;

// Confirm Duplicates in the extension's panel (docs/duplicates.md, step 3): works of my library whose picture looks
// like the work open on the page. The open work need not be saved: its catalog hash if it has one, else its thumbnail
// is hashed now (nothing stored). Not suggested: the open work's own group in my library, pairs I answered Not same.
// Same in the panel merges (POST /me/merges/works); Not same here is my "no" vote on the pair.
public static class LookAlikes
{
    public const int MaxItems = 5;

    public record LookAlike(WorkDto Work, string Reason, int Distance);
    public record NotSameRequest(string? Url, Guid OtherId);

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapGet("/works/look-alikes", Handle);
        app.MapPost("/works/look-alikes/not-same", NotSame);
    }

    private static async Task<IResult> Handle(string? url, string? thumbnailUrl, AppDoomscrollDbContext db,
        ICurrentUser currentUser, IHttpClientFactory http, IOptions<HashOptions> options, CancellationToken ct)
    {
        if (WorkUrl.Parse(url) is not var (platform, externalId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["url"] = ["Not a link to a Pixiv artwork or an X post"],
            });
        }
        var userId = currentUser.UserId;
        var o = options.Value;

        var open = await db.Works.AsNoTracking()
            .Where(w => w.Platform == platform && w.ExternalId == externalId)
            .Select(w => new { w.Id, w.PHash, w.DHash })
            .FirstOrDefaultAsync(ct);
        (long PHash, long DHash)? hashes = open is { PHash: { } p, DHash: { } d } ? (p, d) : null;
        if (hashes is null && await ImageHashWorker.HashAsync(http.CreateClient(GetImage.ClientName), thumbnailUrl, ct) is { } found)
            hashes = (found.PHash, found.DHash);
        if (hashes is not var (pHash, dHash)) return Results.Ok(Array.Empty<LookAlike>());

        // My hashed works, with their group key in my library.
        var mine = await db.UserWorks.AsNoTracking()
            .Where(uw => uw.UserId == userId && uw.Work.PHash != null)
            .Select(uw => new { uw.WorkId, Key = uw.GroupId ?? uw.WorkId, P = uw.Work.PHash!.Value, D = uw.Work.DHash!.Value })
            .ToListAsync(ct);
        var openKey = open is null ? (Guid?)null
            : await db.UserWorks.Where(uw => uw.UserId == userId && uw.WorkId == open.Id)
                .Select(uw => (Guid?)(uw.GroupId ?? uw.WorkId)).FirstOrDefaultAsync(ct);
        var refused = open is null ? [] : (await db.DuplicateVotes
                .Where(v => v.UserId == userId && !v.Yes && v.Pair.Kind == MergeKind.Work
                    && (v.Pair.AId == open.Id || v.Pair.BId == open.Id))
                .Select(v => v.Pair.AId == open.Id ? v.Pair.BId : v.Pair.AId)
                .ToListAsync(ct)).ToHashSet();

        // One per group of mine: its closest source.
        var close = mine
            .Where(m => m.Key != openKey && m.WorkId != open?.Id && !refused.Contains(m.WorkId) && !refused.Contains(m.Key))
            .Select(m => new { m.Key, P = ImageHasher.Distance(pHash, m.P), D = ImageHasher.Distance(dHash, m.D) })
            .Where(m => m.P <= o.MaxPDistance && m.D <= o.MaxDDistance)
            .GroupBy(m => m.Key)
            .Select(g => g.OrderBy(m => m.P).ThenBy(m => m.D).First())
            .OrderBy(m => m.P).ThenBy(m => m.D)
            .Take(MaxItems)
            .ToList();
        if (close.Count == 0) return Results.Ok(Array.Empty<LookAlike>());

        var keys = close.Select(c => c.Key).ToList();
        var works = (await Project(db.UserWorks.AsNoTracking().Where(uw => uw.UserId == userId && keys.Contains(uw.WorkId)),
            db, userId).ToListAsync(ct)).ToDictionary(w => w.Id);
        return Results.Ok(close.Where(c => works.ContainsKey(c.Key))
            .Select(c => new LookAlike(works[c.Key], c.P <= 4 ? "Same picture" : "Similar picture", c.P))
            .ToList());
    }

    // "Not same" for the open work and one of mine: a no vote on the pair (as Not same on a possible duplicate), so
    // neither the panel nor Possible duplicates suggest it again. The open work must be in the catalog (someone
    // saved it); 404 otherwise, and the panel only hides the suggestion.
    private static async Task<IResult> NotSame(NotSameRequest req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        if (WorkUrl.Parse(req.Url) is not var (platform, externalId))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["url"] = ["Not a link to a Pixiv artwork or an X post"],
            });
        }
        var userId = currentUser.UserId;
        var openId = await db.Works.Where(w => w.Platform == platform && w.ExternalId == externalId)
            .Select(w => (Guid?)w.Id).FirstOrDefaultAsync(ct);
        var mine = await db.UserWorks.AnyAsync(uw => uw.UserId == userId && uw.WorkId == req.OtherId, ct);
        if (openId is null || !mine || openId == req.OtherId)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Work not found",
                detail: "The open work is not in the catalog, or the other one is not in your library.");
        }

        var (a, b) = Votes.Order(openId.Value, req.OtherId);
        var suggestion = await db.DuplicateSuggestions.FirstOrDefaultAsync(s =>
            s.UserId == userId && s.Kind == MergeKind.Work && s.AId == a && s.BId == b, ct);
        if (suggestion is not null)
        {
            suggestion.Decision = DuplicateDecision.NotSame;
            suggestion.DecidedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(ct);
        }
        await Votes.AnswerAsync(db, userId, MergeKind.Work, a, b, yes: false, votes.Value, ct);
        return Results.NoContent();
    }
}
