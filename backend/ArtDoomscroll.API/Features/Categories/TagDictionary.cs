using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.Json.Serialization;
using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Features.Categories;

// What a tag means, asked of Danbooru's public dictionary (docs/categories.md): its tags have a kind (character,
// copyright, general, …) and their wiki pages list the other names, among them Pixiv's Japanese tags. Only tag names
// are sent, nothing about works or users.
public static class TagDictionary
{
    public const string Origin = "https://danbooru.donmai.us";
    public const int ChunkSize = 15;
    private const int PageLimit = 200;
    // A name many characters share ("アリス") is taken for the best known one only when nobody else comes close.
    private const int Dominance = 10;

    private const int Copyright = 3;
    private const int Character = 4;

    // Copyright tags that are no series.
    private static readonly HashSet<string> NoSeries = ["original", "copyright_request", "character_request", "commentary_request"];

    public record Meaning(CategoryKind Kind, string Key, string Name);

    private record Tag(string Name, int Category, [property: JsonPropertyName("post_count")] int PostCount);
    private record Page([property: JsonPropertyName("other_names")] string[] OtherNames, Tag? Tag);

    // Every given name with its meaning, or null for none. At most ChunkSize names. Throws when Danbooru does not
    // answer: then nothing is learned.
    public static async Task<Dictionary<string, Meaning?>> LookUpAsync(HttpClient client, IReadOnlyList<string> names, CancellationToken ct)
    {
        try
        {
            var exact = names.Where(n => !n.Contains(',')).ToList();
            var tags = exact.Count == 0 ? [] : await GetAsync<Tag>(client,
                "/tags.json?only=name,category,post_count&limit=100&search[name_comma]=" + Uri.EscapeDataString(string.Join(',', exact)), ct);
            var byName = tags.Where(t => t.PostCount > 0).ToDictionary(t => t.Name);

            var rest = names.Where(n => !byName.ContainsKey(n)).ToList();
            var pages = rest.Count == 0 ? [] : await GetAsync<Page>(client,
                $"/wiki_pages.json?only=other_names,tag[name,category,post_count]&limit={PageLimit}&search[other_names_include_any_lower]="
                + Uri.EscapeDataString(string.Join(' ', rest)), ct);
            // Cut short by the limit: in smaller parts.
            if (pages.Count >= PageLimit && names.Count > 1) return await SplitAsync(client, names, ct);

            var result = new Dictionary<string, Meaning?>();
            foreach (var name in names)
            {
                result[name] = byName.TryGetValue(name, out var tag)
                    ? MeaningOf(tag)
                    : Choose(pages.Where(p => p.Tag is { PostCount: > 0 } && p.OtherNames.Any(o => TagNames.Normalize(o) == name))
                        .Select(p => p.Tag!).ToList());
            }
            return result;
        }
        // A name Danbooru cannot take must not stop the others.
        catch (HttpRequestException e) when (e.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.UnprocessableEntity or HttpStatusCode.InternalServerError)
        {
            return names.Count > 1 ? await SplitAsync(client, names, ct) : new() { [names[0]] = null };
        }
    }

    private static async Task<Dictionary<string, Meaning?>> SplitAsync(HttpClient client, IReadOnlyList<string> names, CancellationToken ct)
    {
        var half = names.Count / 2;
        var first = await LookUpAsync(client, names.Take(half).ToList(), ct);
        foreach (var (name, meaning) in await LookUpAsync(client, names.Skip(half).ToList(), ct)) first[name] = meaning;
        return first;
    }

    // Another name of several tags. Also a general one's ("桜": the flower and some characters): no category. Characters
    // before series ("フリーレン" is both).
    private static Meaning? Choose(List<Tag> tags)
    {
        if (tags.Any(t => t.Category is not (Character or Copyright))) return null;
        foreach (var kind in new[] { Character, Copyright })
        {
            var ranked = tags.Where(t => t.Category == kind).OrderByDescending(t => t.PostCount).ToList();
            if (ranked.Count == 0) continue;
            return ranked.Count == 1 || ranked[0].PostCount >= ranked[1].PostCount * Dominance ? MeaningOf(ranked[0]) : null;
        }
        return null;
    }

    private static Meaning? MeaningOf(Tag tag) => tag.Category switch
    {
        Character => new Meaning(CategoryKind.Character, tag.Name, Label(tag.Name)),
        Copyright when !NoSeries.Contains(tag.Name) => new Meaning(CategoryKind.Series, tag.Name, Label(tag.Name)),
        _ => null,
    };

    private static readonly HashSet<string> SmallWords = ["a", "an", "and", "de", "ga", "in", "no", "ni", "of", "on", "the", "to", "von", "wa", "wo"];

    // "edelgard_von_hresvelg" → "Edelgard von Hresvelg", "saber_(fate)" → "Saber (Fate)".
    internal static string Label(string tag)
    {
        var words = tag.Split('_', StringSplitOptions.RemoveEmptyEntries);
        return string.Join(' ', words.Select((word, i) =>
        {
            if (i > 0 && SmallWords.Contains(word)) return word;
            var at = word.AsSpan().IndexOfAnyExcept("([{\"'");
            return at < 0 ? word : word[..at] + char.ToUpper(word[at], CultureInfo.InvariantCulture) + word[(at + 1)..];
        }));
    }

    private static async Task<List<T>> GetAsync<T>(HttpClient client, string path, CancellationToken ct) =>
        await client.GetFromJsonAsync<List<T>>(Origin + path, JsonSerializerOptions.Web, ct) ?? [];
}
