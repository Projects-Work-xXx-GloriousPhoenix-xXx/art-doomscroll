using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;
using static ArtDoomscroll.API.Features.Duplicates.DuplicateDetector;

namespace ArtDoomscroll.API.Features.Duplicates;

// Keeps a user's possible duplicates (DuplicateSuggestions) up to date: when the library changed since the last scan
// (User.DuplicatesScanKey: counts and the latest additions), the detector runs on the whole library in memory and the
// pending rows are replaced. Answered pairs stay; a pair of groups answered before is not suggested again. On
// request, not in the background: it is a few queries and some string work (docs/duplicates.md).
public static class DuplicateScanner
{
    public record Suggestion(DuplicateSuggestion Row, Guid AGroup, Guid BGroup);

    // Pending suggestions still valid now (both entries in my library, still apart), best first. Scans first if needed.
    public static async Task<List<Suggestion>> PendingAsync(AppDoomscrollDbContext db, Guid userId, CancellationToken ct)
    {
        await RefreshAsync(db, userId, ct);
        var works = await db.UserWorks.Where(uw => uw.UserId == userId)
            .ToDictionaryAsync(uw => uw.WorkId, uw => uw.GroupId ?? uw.WorkId, ct);
        var artists = await db.UserArtists.Where(ua => ua.UserId == userId)
            .ToDictionaryAsync(ua => ua.ArtistId, ua => ua.GroupId ?? ua.ArtistId, ct);
        var pending = await db.DuplicateSuggestions.AsNoTracking()
            .Where(s => s.UserId == userId && s.Decision == null)
            .OrderByDescending(s => s.Score).ThenByDescending(s => s.CreatedAt)
            .ToListAsync(ct);

        var result = new List<Suggestion>();
        foreach (var s in pending)
        {
            var groups = s.Kind == MergeKind.Work ? works : artists;
            if (groups.TryGetValue(s.AId, out var a) && groups.TryGetValue(s.BId, out var b) && a != b)
            {
                result.Add(new Suggestion(s, a, b));
            }
        }
        return result;
    }

    public static async Task RefreshAsync(AppDoomscrollDbContext db, Guid userId, CancellationToken ct)
    {
        var key = await ScanKeyAsync(db, userId, ct);
        var stored = await db.Users.Where(u => u.Id == userId).Select(u => u.DuplicatesScanKey).FirstOrDefaultAsync(ct);
        if (stored == key) return;

        // One scan per user at a time: two pages loading at once would insert the same pairs twice.
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlAsync($"""SELECT 1 FROM "Users" WHERE "Id" = {userId} FOR UPDATE""", ct);
        var user = await db.Users.FirstAsync(u => u.Id == userId, ct);
        if (user.DuplicatesScanKey == key) return;

        var (workRows, workGroups) = await LoadWorksAsync(db, userId, ct);
        var (artistRows, artistGroups) = await LoadArtistsAsync(db, userId, ct);
        var existing = await db.DuplicateSuggestions.Where(s => s.UserId == userId).ToListAsync(ct);
        // Pairs the catalog rejected (votes or a moderator) are not suggested.
        var rejected = (await db.DuplicatePairs.Where(p => p.State == PairState.Rejected)
            .Select(p => new { p.Kind, p.AId, p.BId }).ToListAsync(ct))
            .Select(p => (p.Kind, p.AId, p.BId)).ToHashSet();
        // ...nor pairs I said "not the same" to in any way (a split of what the catalog merged).
        var mine = (await db.DuplicateVotes.Where(v => v.UserId == userId && !v.Yes)
            .Select(v => new { v.Pair.Kind, v.Pair.AId, v.Pair.BId }).ToListAsync(ct))
            .Select(p => (p.Kind, p.AId, p.BId));
        rejected.UnionWith(mine);
        bool NotRejected(string kind, Pair p) => !rejected.Contains((kind, p.AId, p.BId));

        var pictures = await PictureMatchesAsync(db, workGroups, ct);
        var workPairs = Combine(DuplicateDetector.Works(workRows), pictures, workGroups);
        Apply(db, userId, MergeKind.Work, [.. workPairs.Where(p => NotRejected(MergeKind.Work, p))], workGroups, existing);
        // Artists: same handle or name, and artists whose works are the same (merged by me or the same picture).
        var artistPairs = Combine(DuplicateDetector.Artists(artistRows),
            DuplicateDetector.ArtistsFromWorks(workRows, pictures, artistGroups), artistGroups);
        Apply(db, userId, MergeKind.Artist, [.. artistPairs.Where(p => NotRejected(MergeKind.Artist, p))], artistGroups, existing);

        user.DuplicatesScanKey = key;
        await db.SaveChangesAsync(ct);
        await transaction.CommitAsync(ct);
    }

    private static void Apply(AppDoomscrollDbContext db, Guid userId, string kind, List<Pair> found,
        Dictionary<Guid, Guid> groups, List<DuplicateSuggestion> existing)
    {
        var mine = existing.Where(s => s.Kind == kind).ToList();
        Guid Group(Guid id) => groups.TryGetValue(id, out var g) ? g : id;
        (Guid, Guid) GroupPair(Guid a, Guid b) => Group(a).CompareTo(Group(b)) < 0 ? (Group(a), Group(b)) : (Group(b), Group(a));

        // Answered: these groups are not asked about again (Not same; Same is merged, or split apart on purpose).
        var answered = mine.Where(s => s.Decision != null).Select(s => GroupPair(s.AId, s.BId)).ToHashSet();
        var pending = mine.Where(s => s.Decision == null).ToDictionary(s => (s.AId, s.BId));
        var keep = new HashSet<(Guid, Guid)>();

        foreach (var p in found)
        {
            if (answered.Contains(GroupPair(p.AId, p.BId)) || mine.Any(s => s.Decision != null && s.AId == p.AId && s.BId == p.BId)) continue;
            keep.Add((p.AId, p.BId));
            if (pending.TryGetValue((p.AId, p.BId), out var row))
            {
                row.Score = p.Score;
                row.Reason = p.Reason;
            }
            else
            {
                db.DuplicateSuggestions.Add(new DuplicateSuggestion
                {
                    UserId = userId, Kind = kind, AId = p.AId, BId = p.BId, Score = p.Score, Reason = p.Reason,
                });
            }
        }
        // Pending pairs no longer found (merged, removed, renamed): gone.
        db.DuplicateSuggestions.RemoveRange(pending.Where(kv => !keep.Contains(kv.Key)).Select(kv => kv.Value));
    }

    // Pairs of my works whose thumbnails look the same (ImageMatches, step 3), as detector pairs: 1 for (almost) the
    // same hash, 0.9 a few bits more.
    private static async Task<List<Pair>> PictureMatchesAsync(AppDoomscrollDbContext db, Dictionary<Guid, Guid> groups,
        CancellationToken ct)
    {
        var ids = groups.Keys.ToList();
        var matches = await db.ImageMatches.AsNoTracking()
            .Where(m => ids.Contains(m.AId) && ids.Contains(m.BId))
            .Select(m => new { m.AId, m.BId, m.PDistance })
            .ToListAsync(ct);
        return matches
            .Where(m => groups[m.AId] != groups[m.BId])
            .Select(m => new Pair(m.AId, m.BId, IsSamePicture(m.PDistance) ? 1.0 : 0.9, PictureReason(m.PDistance)))
            .ToList();
    }

    private static bool IsSamePicture(int pDistance) => pDistance <= 4;

    internal static string PictureReason(int pDistance) => IsSamePicture(pDistance) ? "Same picture" : "Similar picture";

    // Two kinds of pairs together (text and pictures; names and shared works), one per two groups: the best score;
    // when both say so, both reasons.
    private static List<Pair> Combine(List<Pair> text, List<Pair> pictures, Dictionary<Guid, Guid> groups)
    {
        (Guid, Guid) Key(Pair p)
        {
            var (a, b) = (groups[p.AId], groups[p.BId]);
            return a.CompareTo(b) < 0 ? (a, b) : (b, a);
        }
        var best = text.ToDictionary(Key);
        // Merged works can match by several of their pictures: only the closest match counts, or its reason would repeat.
        foreach (var p in pictures.GroupBy(Key).Select(g => g.MaxBy(p => p.Score)!))
        {
            var key = Key(p);
            if (!best.TryGetValue(key, out var t))
            {
                best[key] = p;
                continue;
            }
            // "Same picture · same artist · similar title".
            var reason = p.Reason + " · " + char.ToLowerInvariant(t.Reason[0]) + t.Reason[1..];
            best[key] = t with { Score = Math.Max(t.Score, p.Score), Reason = reason };
        }
        return [.. best.Values];
    }

    private static async Task<(List<WorkRow>, Dictionary<Guid, Guid>)> LoadWorksAsync(AppDoomscrollDbContext db,
        Guid userId, CancellationToken ct)
    {
        var artistGroups = await db.UserArtists.Where(ua => ua.UserId == userId)
            .ToDictionaryAsync(ua => ua.ArtistId, ua => ua.GroupId ?? ua.ArtistId, ct);
        var rows = await db.UserWorks.AsNoTracking()
            .Where(uw => uw.UserId == userId)
            .Select(uw => new
            {
                uw.WorkId,
                Group = uw.GroupId ?? uw.WorkId,
                uw.Work.Platform,
                uw.Work.Title,
                uw.Work.PublishedAt,
                uw.Work.ArtistProfile.ArtistId,
                uw.Work.ArtistProfile.Handle,
                ProfileName = uw.Work.ArtistProfile.DisplayName,
                ArtistName = uw.Work.ArtistProfile.Artist.DisplayName,
            })
            .ToListAsync(ct);

        var works = rows.Select(r => new WorkRow(
            r.WorkId, r.Group, r.Platform, r.Title,
            artistGroups.TryGetValue(r.ArtistId, out var g) ? g : r.ArtistId,
            new[] { r.ProfileName, r.ArtistName }.OfType<string>().ToList(),
            r.Handle, r.PublishedAt)).ToList();
        return (works, rows.ToDictionary(r => r.WorkId, r => r.Group));
    }

    private static async Task<(List<ArtistRow>, Dictionary<Guid, Guid>)> LoadArtistsAsync(AppDoomscrollDbContext db,
        Guid userId, CancellationToken ct)
    {
        var rows = await db.UserArtists.AsNoTracking()
            .Where(ua => ua.UserId == userId)
            .Select(ua => new
            {
                ua.ArtistId,
                Group = ua.GroupId ?? ua.ArtistId,
                ua.Artist.DisplayName,
                Profiles = ua.Artist.Profiles.Select(p => new { p.Platform, p.Handle, p.DisplayName }).ToList(),
            })
            .ToListAsync(ct);

        var artists = rows.Select(r => new ArtistRow(
            r.ArtistId, r.Group,
            r.Profiles.Select(p => p.Platform).Distinct().ToList(),
            r.Profiles.Select(p => p.DisplayName).Append(r.DisplayName).OfType<string>().ToList(),
            r.Profiles.Select(p => p.Handle).OfType<string>().ToList())).ToList();
        return (artists, rows.ToDictionary(r => r.ArtistId, r => r.Group));
    }

    // Changes when works or artists are added or removed, merged, split or a merge undone; status changes do not.
    private static async Task<string> ScanKeyAsync(AppDoomscrollDbContext db, Guid userId, CancellationToken ct)
    {
        var works = await db.UserWorks.Where(uw => uw.UserId == userId)
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Last = g.Max(uw => uw.AddedAt) })
            .FirstOrDefaultAsync(ct);
        var artists = await db.UserArtists.Where(ua => ua.UserId == userId)
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Last = g.Max(ua => ua.AddedAt) })
            .FirstOrDefaultAsync(ct);
        // A split (or an undone merge) parts groups: a pair hidden inside one group can be suggested again.
        var merges = await db.MergeLogs.Where(m => m.UserId == userId)
            .GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Undone = g.Max(m => m.UndoneAt) })
            .FirstOrDefaultAsync(ct);
        // New picture matches (anyone's works being hashed) may concern my works: rescan when there are new ones.
        var pictures = await db.ImageMatches.GroupBy(_ => 1)
            .Select(g => new { Count = g.Count(), Last = g.Max(m => m.CreatedAt) })
            .FirstOrDefaultAsync(ct);
        return $"v{Version}:w{works?.Count ?? 0}@{works?.Last.Ticks ?? 0}:a{artists?.Count ?? 0}@{artists?.Last.Ticks ?? 0}"
            + $":m{merges?.Count ?? 0}@{merges?.Undone?.Ticks ?? 0}:p{pictures?.Count ?? 0}@{pictures?.Last.Ticks ?? 0}";
    }

    // Raise when the detector changes, so every library is scanned again with it.
    private const int Version = 5;
}
