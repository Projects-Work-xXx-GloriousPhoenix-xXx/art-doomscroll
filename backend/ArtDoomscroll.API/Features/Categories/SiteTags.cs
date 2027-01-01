using System.Net;
using System.Text.Json;
using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Features.Categories;

// A saved work's tags from its site's public JSON, without any account: for works saved before the extension sent
// tags. Only Pixiv and Danbooru answer a server; the other sites' tags come with the extension.
public static class SiteTags
{
    public static readonly Platform[] Platforms = [Platform.Pixiv, Platform.Danbooru];

    // Null: the site did not answer, ask again later. Empty: no tags, or the work is gone.
    public static async Task<string[]?> ReadAsync(HttpClient client, Platform platform, string externalId, CancellationToken ct)
    {
        var url = platform switch
        {
            Platform.Pixiv => $"https://www.pixiv.net/ajax/illust/{Uri.EscapeDataString(externalId)}",
            Platform.Danbooru => $"{TagDictionary.Origin}/posts/{Uri.EscapeDataString(externalId)}.json?only=tag_string_character,tag_string_copyright",
            _ => throw new ArgumentOutOfRangeException(nameof(platform)),
        };
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, url);
            if (platform == Platform.Pixiv) request.Headers.Referrer = new Uri("https://www.pixiv.net/");
            using var response = await client.SendAsync(request, ct);
            if (response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone) return [];
            if (!response.IsSuccessStatusCode) return null;
            using var json = await JsonDocument.ParseAsync(await response.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            return TagNames.Normalize(platform == Platform.Pixiv ? Pixiv(json.RootElement) : Danbooru(json.RootElement));
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or KeyNotFoundException or InvalidOperationException
            or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return null;
        }
    }

    private static List<string?> Pixiv(JsonElement root) =>
        root.GetProperty("body").GetProperty("tags").GetProperty("tags").EnumerateArray()
            .Select(t => t.GetProperty("tag").GetString()).ToList();

    private static IEnumerable<string?> Danbooru(JsonElement root) =>
        new[] { "tag_string_character", "tag_string_copyright" }
            .SelectMany(p => (root.GetProperty(p).GetString() ?? "").Split(' ', StringSplitOptions.RemoveEmptyEntries));
}
