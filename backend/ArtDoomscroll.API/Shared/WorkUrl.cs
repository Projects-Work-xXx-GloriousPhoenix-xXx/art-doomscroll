using System.Text.RegularExpressions;
using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Shared;

// A work's platform and id from a link pasted by the user (Report duplicate): a Pixiv artwork, an X post, a
// Danbooru post, an ArtStation project or a DeviantArt deviation.
public static partial class WorkUrl
{
    [GeneratedRegex(@"^/(?:[a-z]{2}/)?artworks/(\d+)")]
    private static partial Regex PixivArtwork();

    [GeneratedRegex(@"^/(?:[A-Za-z0-9_]{1,15}|i(?:/web)?)/status/(\d+)")]
    private static partial Regex XStatus();

    [GeneratedRegex(@"^/posts/(\d+)")]
    private static partial Regex DanbooruPost();

    // ArtStation: /artwork/<hash_id>; a portfolio site's project (<name>.artstation.com/projects/<hash_id>) is the same.
    [GeneratedRegex(@"^/(?:artwork|projects)/([A-Za-z0-9]+)/?$")]
    private static partial Regex ArtStationProject();

    // DeviantArt: /<user>/art/<Title-words>-<id> (the title part may be empty).
    [GeneratedRegex(@"^/[A-Za-z0-9-]+/art/(?:[^/]*-)?(\d+)/?$")]
    private static partial Regex DeviantArtDeviation();

    public static (Platform Platform, string ExternalId)? Parse(string? url)
    {
        if (!Uri.TryCreate(url?.Trim(), UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http"))
            return null;
        var host = uri.Host.ToLowerInvariant();
        if (host is "www.pixiv.net" or "pixiv.net")
        {
            var m = PixivArtwork().Match(uri.AbsolutePath);
            return m.Success ? (Platform.Pixiv, m.Groups[1].Value) : null;
        }
        if (host is "x.com" or "www.x.com" or "twitter.com" or "www.twitter.com" or "mobile.x.com" or "mobile.twitter.com")
        {
            var m = XStatus().Match(uri.AbsolutePath);
            return m.Success ? (Platform.X, m.Groups[1].Value) : null;
        }
        if (host is "danbooru.donmai.us" or "safebooru.donmai.us")
        {
            var m = DanbooruPost().Match(uri.AbsolutePath);
            return m.Success ? (Platform.Danbooru, m.Groups[1].Value) : null;
        }
        if (host is "www.artstation.com" or "artstation.com" || host.EndsWith(".artstation.com"))
        {
            var m = ArtStationProject().Match(uri.AbsolutePath);
            return m.Success ? (Platform.ArtStation, m.Groups[1].Value) : null;
        }
        if (host is "www.deviantart.com" or "deviantart.com")
        {
            var m = DeviantArtDeviation().Match(uri.AbsolutePath);
            return m.Success ? (Platform.DeviantArt, m.Groups[1].Value) : null;
        }
        return null;
    }
}
