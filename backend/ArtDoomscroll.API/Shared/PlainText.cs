using System.Net;

namespace ArtDoomscroll.API.Shared;

// Titles and names as people read them. Some platforms hand them over HTML-escaped ("Tea &amp; Cake", "&#39;"), and
// the site shows text as text, so "&amp;" would show as is. Applied where titles and names come in (AddWork,
// ArtistProfileResolver, ImportLibrary). Empty or blank: null.
public static class PlainText
{
    public static string? From(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        // Twice: "&amp;amp;" (escaped twice on the way) is "&" too.
        var decoded = WebUtility.HtmlDecode(WebUtility.HtmlDecode(value)).Trim();
        return decoded.Length == 0 ? null : decoded;
    }
}
