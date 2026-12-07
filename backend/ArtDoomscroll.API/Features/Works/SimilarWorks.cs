using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Works.ListWorks;

namespace ArtDoomscroll.API.Features.Works;

// "Similar results" for a search: my works whose title, artist name or handle is close to a term (pg_trgm
// word_similarity) but does not contain it, so these are exactly what GET /works missed: typos, other spellings.
// Same filters as GET /works; the best matches first, not paged.
public static class SimilarWorks
{
    public const int DefaultLimit = 20;
    public const int MaxLimit = 50;

    public record Query(
        string[]? Search = null,
        WorkStatus? Status = null,
        Platform? Platform = null,
        Guid? ArtistId = null,
        int Limit = DefaultLimit);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/works/similar", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        // Too short or no terms: nothing is reliably similar, an empty list rather than noise.
        var terms = Trigram.Terms(q.Search);
        if (terms.Length == 0)
        {
            return Results.Ok(Array.Empty<WorkDto>());
        }

        var userId = currentUser.UserId;
        var filtered = Filter(db, userId, q.Status, q.Platform, q.ArtistId);
        var exact = WhereSearch(filtered, SqlLike.ContainsPatterns(q.Search)).Select(uw => uw.WorkId);

        // Score: the best of every term against every field (GREATEST skips a NULL title or handle).
        var scored = filtered
            .Where(uw => !exact.Contains(uw.WorkId))
            .Select(uw => new
            {
                UserWork = uw,
                Score = terms.Max(t => Math.Max(
                    Trigram.WordSimilarity(t, uw.Work.Title),
                    Math.Max(
                        Trigram.WordSimilarity(t, uw.Work.ArtistProfile.Artist.DisplayName),
                        Trigram.WordSimilarity(t, uw.Work.ArtistProfile.Handle)))),
            })
            .Where(x => x.Score >= Trigram.Threshold)
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.UserWork.AddedAt)
            .ThenBy(x => x.UserWork.WorkId)
            .Take(Math.Clamp(q.Limit, 1, MaxLimit))
            .Select(x => x.UserWork);

        var items = await Project(scored, db, userId).ToListAsync(ct);
        return Results.Ok(items);
    }
}
