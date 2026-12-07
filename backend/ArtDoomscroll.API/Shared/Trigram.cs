namespace ArtDoomscroll.API.Shared;

// Fuzzy matching with PostgreSQL's pg_trgm (installed in the "extensions" schema by a migration):
// "similar results" for a search that found nothing exactly (typos, other spellings).
public static class Trigram
{
    // word_similarity(term, text): how well the term matches the most similar part of the text, 0..1.
    // 0.5 was picked by trying it: catches typos ("donovath" → donovanth) and close Japanese titles without noise.
    public const double Threshold = 0.5;

    // Shorter terms have one or two trigrams, so almost anything is "similar" to them.
    public const int MinTermLength = 3;

    // Translated to extensions.word_similarity (registered in AppDoomscrollDbContext); only usable in queries.
    // NULL text gives NULL, which GREATEST (Math.Max in queries) skips.
    public static double WordSimilarity(string term, string? text) =>
        throw new NotSupportedException("Trigram.WordSimilarity is translated to SQL and cannot be called directly.");

    // Search terms usable for similarity: trimmed, long enough, without duplicates, at most SqlLike.MaxTerms.
    public static string[] Terms(IEnumerable<string>? terms) =>
        (terms ?? [])
            .Select(t => t.Trim())
            .Where(t => t.Length >= MinTermLength)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(SqlLike.MaxTerms)
            .ToArray();
}
