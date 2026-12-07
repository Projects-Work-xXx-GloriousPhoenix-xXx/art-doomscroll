namespace ArtDoomscroll.API.Shared;

// Builds LIKE / ILIKE patterns from user input. In LIKE, % (any string) and _ (any character) are wildcards,
// so they are escaped to match literally with \, PostgreSQL's default escape character.
public static class SqlLike
{
    // A search may come in several spellings (the site adds kana variants of romaji): at most this many are used.
    public const int MaxTerms = 5;

    // Patterns matching any of the search terms anywhere in the value: trimmed, blanks and duplicates dropped.
    // Use as patterns.Any(p => EF.Functions.ILike(column, p)), translated to: column ILIKE ANY (@patterns).
    public static string[] ContainsPatterns(IEnumerable<string>? terms) =>
        (terms ?? [])
            .Select(t => t.Trim())
            .Where(t => t.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Take(MaxTerms)
            .Select(t => $"%{Escape(t)}%")
            .ToArray();

    // The escape character itself first, so the ones added for % and _ are not doubled.
    public static string Escape(string value) =>
        value.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_");
}
