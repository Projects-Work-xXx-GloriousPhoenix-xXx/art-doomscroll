using System.Text.RegularExpressions;
using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Shared;

// A work's platform and id from a link pasted by the user (Report duplicate): a Pixiv artwork or an X post.
public static partial class WorkUrl
{
    [GeneratedRegex(@"^/(?:[a-z]{2}/)?artworks/(\d+)")]
    private static partial Regex PixivArtwork();

    [GeneratedRegex(@"^/(?:[A-Za-z0-9_]{1,15}|i(?:/web)?)/status/(\d+)")]
    private static partial Regex XStatus();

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
        return null;
    }
}
