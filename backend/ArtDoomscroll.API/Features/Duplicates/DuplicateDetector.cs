using System.Globalization;
using System.Text;
using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Features.Duplicates;

// Finds possible duplicates in one library by text (docs/duplicates.md, Possible duplicates), without images: pure,
// on rows already loaded. Works: the same artist (the same artist, merged artists, or the same handle or name on
// another platform) and similar titles, on different platforms. Artists: the same handle or name on another
// platform. Close publish dates add a little.
public static class DuplicateDetector
{
    public const double MinTitleScore = 0.6;
    private static readonly TimeSpan SameDay = TimeSpan.FromDays(3);

    // Titles that say nothing: two "Untitled" works of one artist are not the same work.
    private static readonly HashSet<string> GenericTitles =
    [
        "untitled", "notitle", "無題", "無題イラスト", "イラスト", "illustration", "illust", "sketch", "落書き", "rakugaki",
        "らくがき", "wip", "commission", "doodle", "art", "fanart",
    ];

    public record WorkRow(Guid Id, Guid GroupKey, Platform Platform, string? Title, Guid ArtistGroupKey,
        IReadOnlyList<string> ArtistNames, string? Handle, DateTime? PublishedAt);

    public record ArtistRow(Guid Id, Guid GroupKey, IReadOnlyList<Platform> Platforms, IReadOnlyList<string> Names,
        IReadOnlyList<string> Handles);

    public record Pair(Guid AId, Guid BId, double Score, string Reason);

    public static List<Pair> Works(IReadOnlyList<WorkRow> works)
    {
        // Works by "the same artist" share a key: the artist's group, a handle, a name.
        var byKey = new Dictionary<string, List<WorkRow>>();
        foreach (var w in works)
        {
            if (TitleKey(w.Title) is null) continue;
            foreach (var key in ArtistKeys(w)) Add(byKey, key, w);
        }

        // Per pair of groups the best pair of their works.
        var best = new Dictionary<(Guid, Guid), Pair>();
        foreach (var group in byKey.Values)
        {
            for (var i = 0; i < group.Count; i++)
            for (var j = i + 1; j < group.Count; j++)
            {
                var (a, b) = (group[i], group[j]);
                if (a.GroupKey == b.GroupKey || a.Platform == b.Platform) continue;
                var title = TitleScore(a.Title, b.Title);
                if (title < MinTitleScore) continue;

                var close = a.PublishedAt is { } pa && b.PublishedAt is { } pb && (pa - pb).Duration() <= SameDay;
                var score = Math.Min(1, title + (close ? 0.1 : 0));
                var reason = "Same artist · " + (title >= 0.99 ? "same title" : "similar title")
                    + (close ? " · posted within 3 days" : "");
                var (first, second) = a.Id.CompareTo(b.Id) < 0 ? (a, b) : (b, a);
                var groups = Ordered(first.GroupKey, second.GroupKey);
                if (!best.TryGetValue(groups, out var known) || known.Score < score)
                {
                    best[groups] = new Pair(first.Id, second.Id, score, reason);
                }
            }
        }
        return [.. best.Values];
    }

    public static List<Pair> Artists(IReadOnlyList<ArtistRow> artists)
    {
        var byKey = new Dictionary<string, List<ArtistRow>>();
        foreach (var a in artists)
        {
            foreach (var h in a.Handles.Select(Normalize).Where(h => h.Length >= 2).Distinct()) Add(byKey, "h:" + h, a);
            foreach (var n in a.Names.Select(Normalize).Where(n => n.Length >= 3).Distinct()) Add(byKey, "n:" + n, a);
        }

        var best = new Dictionary<(Guid, Guid), Pair>();
        foreach (var (key, group) in byKey)
        {
            for (var i = 0; i < group.Count; i++)
            for (var j = i + 1; j < group.Count; j++)
            {
                var (a, b) = (group[i], group[j]);
                // Another platform: on one platform the same name is two people more often than one.
                if (a.GroupKey == b.GroupKey || a.Platforms.All(b.Platforms.Contains) && b.Platforms.All(a.Platforms.Contains)) continue;
                var byHandle = key.StartsWith("h:");
                var score = byHandle ? 1.0 : 0.9;
                var (first, second) = a.Id.CompareTo(b.Id) < 0 ? (a, b) : (b, a);
                var groups = Ordered(first.GroupKey, second.GroupKey);
                if (!best.TryGetValue(groups, out var known) || known.Score < score)
                {
                    best[groups] = new Pair(first.Id, second.Id, score, byHandle ? "Same handle" : "Same name");
                }
            }
        }
        return [.. best.Values];
    }

    private static IEnumerable<string> ArtistKeys(WorkRow w)
    {
        yield return "g:" + w.ArtistGroupKey;
        if (w.Handle is { } h && Normalize(h) is { Length: >= 2 } nh) yield return "h:" + nh;
        foreach (var n in w.ArtistNames.Select(Normalize).Where(n => n.Length >= 3).Distinct()) yield return "n:" + n;
    }

    // 1 for the same title; 0.9 when one contains the other (an X post's text is the title and more); else how many
    // three-letter pieces they share. Short and generic titles: 0.
    public static double TitleScore(string? a, string? b)
    {
        var (ka, kb) = (TitleKey(a), TitleKey(b));
        if (ka is null || kb is null) return 0;
        if (ka == kb) return 1;
        var (shorter, longer) = ka.Length <= kb.Length ? (ka, kb) : (kb, ka);
        if (shorter.Length >= 5 && longer.Contains(shorter, StringComparison.Ordinal)) return 0.9;
        return Jaccard(Trigrams(ka), Trigrams(kb));
    }

    private static string? TitleKey(string? title)
    {
        var key = Normalize(title);
        return key.Length < 3 || GenericTitles.Contains(key) ? null : key;
    }

    // Letters and digits only, lower case, full-width forms folded (NFKC): "Street Fighter: Summer!" → streetfightersummer.
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return "";
        var folded = text.Normalize(NormalizationForm.FormKC).ToLowerInvariant();
        var sb = new StringBuilder(folded.Length);
        foreach (var c in folded)
        {
            var cat = char.GetUnicodeCategory(c);
            if (char.IsLetterOrDigit(c) || cat is UnicodeCategory.NonSpacingMark) sb.Append(c);
        }
        return sb.ToString();
    }

    private static HashSet<string> Trigrams(string s)
    {
        var set = new HashSet<string>();
        for (var i = 0; i + 3 <= s.Length; i++) set.Add(s.Substring(i, 3));
        return set;
    }

    private static double Jaccard(HashSet<string> a, HashSet<string> b)
    {
        if (a.Count == 0 || b.Count == 0) return 0;
        var common = a.Count(b.Contains);
        return (double)common / (a.Count + b.Count - common);
    }

    private static (Guid, Guid) Ordered(Guid a, Guid b) => a.CompareTo(b) < 0 ? (a, b) : (b, a);

    private static void Add<T>(Dictionary<string, List<T>> map, string key, T value)
    {
        if (!map.TryGetValue(key, out var list)) map[key] = list = [];
        list.Add(value);
    }
}
