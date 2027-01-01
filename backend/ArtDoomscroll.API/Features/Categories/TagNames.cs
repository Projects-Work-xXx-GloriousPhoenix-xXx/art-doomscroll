using System.Text;
using System.Text.RegularExpressions;

namespace ArtDoomscroll.API.Features.Categories;

// A site's tag as it is stored and compared (docs/categories.md): one form of wide and narrow letters, lower case,
// "_" for spaces, no leading "#" — as Danbooru writes the names it knows a tag by.
public static partial class TagNames
{
    public const int MaxLength = 100;
    private const int MaxTags = 100;

    public static string? Normalize(string? tag)
    {
        if (string.IsNullOrWhiteSpace(tag)) return null;
        // PostgreSQL takes no NUL, and a cut emoji is no valid text.
        var name = Spaces().Replace(tag.Replace("\0", "").Trim().TrimStart('#'), "_");
        try
        {
            name = name.Normalize(NormalizationForm.FormKC).ToLowerInvariant();
        }
        catch (ArgumentException)
        {
            return null;
        }
        // Pixiv's popularity marks ("10000users入り") say nothing about the picture.
        return name.Length is 0 or > MaxLength || PopularityMark().IsMatch(name) ? null : name;
    }

    public static string[] Normalize(IEnumerable<string?> tags) =>
        tags.Select(Normalize).OfType<string>().Distinct().Take(MaxTags).ToArray();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    [GeneratedRegex(@"\d+\+?_?users")]
    private static partial Regex PopularityMark();
}
