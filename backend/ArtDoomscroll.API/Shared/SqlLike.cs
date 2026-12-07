namespace ArtDoomscroll.API.Shared;

// Builds LIKE / ILIKE patterns from user input. In LIKE, % (any string) and _ (any character) are wildcards,
// so they are escaped to match literally. Pass EscapeCharacter as the third argument of EF.Functions.ILike
// (SQL: ILIKE ... ESCAPE '\').
public static class SqlLike
{
    public const string EscapeCharacter = @"\";

    // Pattern matching the search text anywhere in the value.
    public static string ContainsPattern(string search) => $"%{Escape(search.Trim())}%";

    // The escape character itself first, so the ones added for % and _ are not doubled.
    public static string Escape(string value) =>
        value.Replace(@"\", @"\\").Replace("%", @"\%").Replace("_", @"\_");
}
