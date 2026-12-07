using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Artists.ListArtists;

namespace ArtDoomscroll.API.Features.Artists;

// "Similar results" for a search: my artists whose name, profile name or handle is close to a term (pg_trgm
// word_similarity) but does not contain it, so these are exactly what GET /artists missed: typos, other spellings.
// Same filters as GET /artists; the best matches first, not paged.
public static class SimilarArtists
{
    public const int DefaultLimit = 20;
    public const int MaxLimit = 50;

    public record Query(
        string[]? Search = null,
        ArtistStatus? Status = null,
        Platform? Platform = null,
        int Limit = DefaultLimit);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/artists/similar", Handle);
    private static async Task<IResult> Handle([AsParameters] Query q,
        AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        // Too short or no terms: nothing is reliably similar, an empty list rather than noise.
        var terms = Trigram.Terms(q.Search);
        if (terms.Length == 0)
        {
            return Results.Ok(Array.Empty<ArtistDto>());
        }

        var userId = currentUser.UserId;
        var filtered = Filter(db, userId, q.Status, q.Platform);
        var exact = WhereSearch(filtered, SqlLike.ContainsPatterns(q.Search)).Select(ua => ua.ArtistId);

        // Score: the best of every term against the artist's name and every profile's name and handle
        // (GREATEST skips NULLs; an artist without profiles is scored by the name alone).
        var scored = filtered
            .Where(ua => !exact.Contains(ua.ArtistId))
            .Select(ua => new
            {
                UserArtist = ua,
                Score = terms.Max(t => Math.Max(
                    Trigram.WordSimilarity(t, ua.Artist.DisplayName),
                    ua.Artist.Profiles.Max(p => (double?)Math.Max(
                        Trigram.WordSimilarity(t, p.Handle),
                        Trigram.WordSimilarity(t, p.DisplayName))) ?? 0)),
            })
            .Where(x => x.Score >= Trigram.Threshold)
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.UserArtist.AddedAt)
            .ThenBy(x => x.UserArtist.ArtistId)
            .Take(Math.Clamp(q.Limit, 1, MaxLimit))
            .Select(x => x.UserArtist);

        var items = await Project(scored, db, userId).ToListAsync(ct);
        return Results.Ok(items);
    }
}
