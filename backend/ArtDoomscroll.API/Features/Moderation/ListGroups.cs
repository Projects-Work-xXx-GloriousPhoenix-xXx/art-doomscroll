using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Moderation;

// The Moderation page (moderators, docs/duplicates.md): groups of catalog pairs with their votes. view=queue: reported
// and disputed ones, reported first, then by votes (the review queue); waiting: groups nobody reported; decided: what
// was merged and rejected, newest first, a group per decision. Who voted is not shown, only how many.
public static class ListGroups
{
    public record SideLink(Platform Platform, string Url);
    // A work: title, artist, thumbnail, its link. An artist: name, handles, avatar, profile links. In an undecided group
    // it stands for its whole catalog group, with every link.
    public record Side(Guid Id, string? Title, string? Subtitle, string? ImageUrl, string? Url, MediaType? MediaType,
        List<SideLink> Links);
    public record PairDto(Guid Id, Guid AId, Guid BId, int Yes, int No);
    // State: Open, Merged or Rejected. DisputedAfterMerge: merged, and someone said "not the same" since (a split in
    // their library).
    public record GroupDto(Guid Id, string Kind, string State, bool Reported, bool Disputed, bool DisputedAfterMerge,
        DateTime? DecidedAt, string? DecidedBy, List<Side> Items, List<PairDto> Pairs);

    public const int PageSize = 25;

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapGet("/moderation/groups", Handle).RequireRole(Role.Moderator);
        app.MapGet("/moderation/count", Count).RequireRole(Role.Moderator);
    }

    private static async Task<IResult> Count(AppDoomscrollDbContext db, CancellationToken ct) =>
        Results.Ok(new { (await ModerationGroups.OpenAsync(db, queue: true, ct)).Count });

    private static async Task<IResult> Handle(AppDoomscrollDbContext db, CancellationToken ct, string view = "queue", int page = 1)
    {
        page = Math.Max(1, page);
        int total;
        List<List<ModerationGroups.Row>> groups;
        if (view == "decided")
        {
            (total, groups) = await DecidedAsync(db, page, ct);
        }
        else
        {
            var all = await ModerationGroups.OpenAsync(db, queue: view != "waiting", ct);
            total = all.Count;
            groups = all.Skip((page - 1) * PageSize).Take(PageSize).ToList();
        }

        var byIds = groups.SelectMany(g => g).Select(r => r.Pair.DecidedById).OfType<Guid>().Distinct().ToList();
        var names = await db.Users.Where(u => byIds.Contains(u.Id)).ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);
        // Undecided groups show catalog groups, decided ones the works (artists) themselves.
        var sides = new Dictionary<(string Kind, bool Open), Dictionary<Guid, Side>>();
        foreach (var part in groups.GroupBy(g => (g[0].Pair.Kind, Open: IsOpen(g))))
        {
            var ids = part.SelectMany(g => g).SelectMany(r => new[] { r.A, r.B }).Distinct().ToList();
            sides[part.Key] = part.Key.Kind == MergeKind.Work
                ? await WorksAsync(db, ids, part.Key.Open, ct)
                : await ArtistsAsync(db, ids, part.Key.Open, ct);
        }

        var items = groups.Select(g => ToDto(g, sides[(g[0].Pair.Kind, IsOpen(g))], names)).Where(g => g.Items.Count > 1).ToList();
        return Results.Ok(new Page<GroupDto>(page, PageSize, total, items));
    }

    private static bool IsOpen(List<ModerationGroups.Row> group) => group[0].Pair.State is PairState.Open or PairState.Disputed;

    // One decision is one group: its pairs were stamped together (DecideGroup).
    private static async Task<(int, List<List<ModerationGroups.Row>>)> DecidedAsync(AppDoomscrollDbContext db, int page, CancellationToken ct)
    {
        var decided = db.DuplicatePairs.Where(p => p.State == PairState.Merged || p.State == PairState.Rejected);
        var keys = decided.GroupBy(p => new { p.DecidedAt, p.Kind, p.State, p.DecidedById }).Select(g => g.Key);
        var total = await keys.CountAsync(ct);
        var shown = await keys.OrderByDescending(k => k.DecidedAt).ThenBy(k => k.Kind).ThenBy(k => k.State).ThenBy(k => k.DecidedById)
            .Skip((page - 1) * PageSize).Take(PageSize).ToListAsync(ct);
        var times = shown.Select(k => k.DecidedAt).Distinct().ToList();
        var rows = (await ModerationGroups.RowsAsync(decided.Where(p => times.Contains(p.DecidedAt)), ct))
            .ToLookup(r => new { r.Pair.DecidedAt, r.Pair.Kind, r.Pair.State, r.Pair.DecidedById });
        return (total, shown.Select(k => rows[k].ToList()).Where(g => g.Count > 0).ToList());
    }

    private static GroupDto ToDto(List<ModerationGroups.Row> group, Dictionary<Guid, Side> sides, Dictionary<Guid, string> names)
    {
        var first = group[0].Pair;
        var pairs = group.Where(r => sides.ContainsKey(r.A) && sides.ContainsKey(r.B))
            .OrderByDescending(r => r.Yes - r.No).ToList();
        var by = first.DecidedById is { } id ? names.GetValueOrDefault(id) : null;
        return new GroupDto(first.Id, first.Kind, IsOpen(group) ? PairState.Open : first.State,
            group.Any(r => r.Pair.Reported), group.Any(r => r.Pair.State == PairState.Disputed),
            first.State == PairState.Merged && group.Any(r => r.Disputes),
            first.DecidedAt, by,
            pairs.SelectMany(r => new[] { r.A, r.B }).Distinct().Select(i => sides[i]).ToList(),
            pairs.Select(r => new PairDto(r.Pair.Id, r.A, r.B, r.Yes, r.No)).ToList());
    }

    private static async Task<Dictionary<Guid, Side>> WorksAsync(AppDoomscrollDbContext db, List<Guid> ids, bool whole, CancellationToken ct)
    {
        var works = await db.Works.AsNoTracking()
            .Where(w => ids.Contains(w.Id) || whole && w.CatalogGroupId != null && ids.Contains(w.CatalogGroupId.Value))
            .Select(w => new { w.Id, Key = w.CatalogGroupId ?? w.Id, w.Title, Artist = w.ArtistProfile.Artist.DisplayName, w.ThumbnailUrl, w.Url, w.Platform, w.MediaType })
            .ToListAsync(ct);
        return works.Where(w => ids.Contains(w.Id)).ToDictionary(w => w.Id, w => new Side(w.Id, w.Title, w.Artist, w.ThumbnailUrl,
            w.Url, w.MediaType, [.. works.Where(m => m.Id == w.Id || whole && m.Key == w.Id).OrderBy(m => m.Id != w.Id)
                .Select(m => new SideLink(m.Platform, m.Url))]));
    }

    private static async Task<Dictionary<Guid, Side>> ArtistsAsync(AppDoomscrollDbContext db, List<Guid> ids, bool whole, CancellationToken ct)
    {
        var artists = await db.Artists.AsNoTracking()
            .Where(a => ids.Contains(a.Id) || whole && a.CatalogGroupId != null && ids.Contains(a.CatalogGroupId.Value))
            .Select(a => new
            {
                a.Id, Key = a.CatalogGroupId ?? a.Id, a.DisplayName,
                Profiles = a.Profiles.Select(p => new { p.Platform, p.ProfileUrl, p.Handle, p.AvatarUrl }).ToList(),
            })
            .ToListAsync(ct);
        return artists.Where(a => ids.Contains(a.Id)).ToDictionary(a => a.Id, a =>
        {
            var profiles = artists.Where(m => m.Id == a.Id || whole && m.Key == a.Id).OrderBy(m => m.Id != a.Id)
                .SelectMany(m => m.Profiles).ToList();
            return new Side(a.Id, a.DisplayName,
                string.Join(" · ", profiles.Where(p => p.Handle != null).Select(p => "@" + p.Handle).Distinct()),
                profiles.Select(p => p.AvatarUrl).FirstOrDefault(u => u != null),
                profiles.Select(p => p.ProfileUrl).FirstOrDefault(), null,
                [.. profiles.Select(p => new SideLink(p.Platform, p.ProfileUrl))]);
        });
    }
}
