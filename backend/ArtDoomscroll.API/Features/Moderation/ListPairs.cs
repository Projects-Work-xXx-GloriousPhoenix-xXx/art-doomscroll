using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Moderation;

// The Moderation page (moderators, docs/duplicates.md): catalog pairs with their votes. view=queue: reported and
// disputed pairs, reported first, then by votes (the review queue); waiting: open pairs nobody reported, by votes;
// decided: merged and rejected, newest first. Who voted is not shown, only how many.
public static class ListPairs
{
    public record SideLink(Platform Platform, string Url);
    // A work: title, artist, thumbnail, its link. An artist: name, handles, avatar, profile links.
    public record Side(Guid Id, string? Title, string? Subtitle, string? ImageUrl, string? Url, Platform? Platform,
        MediaType? MediaType, List<SideLink> Links);
    // DisputedAfterMerge: merged, and someone said "not the same" since (a split in their library).
    public record PairDto(Guid Id, string Kind, string State, bool Reported, int Yes, int No, DateTime CreatedAt,
        DateTime? DecidedAt, string? DecidedBy, bool DisputedAfterMerge, Side A, Side B);

    public const int PageSize = 25;

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapGet("/moderation/pairs", Handle).RequireRole(Role.Moderator);
        app.MapGet("/moderation/count", Count).RequireRole(Role.Moderator);
    }

    // Reported pairs only while someone still says "same" (a split takes the yes back). Merged pairs with a "no" newer
    // than the decision (someone split what the catalog merged): back for review until Keep merged or Undo merge.
    public static IQueryable<DuplicatePair> Queue(AppDoomscrollDbContext db) =>
        db.DuplicatePairs.Where(p => p.State == PairState.Disputed
            || p.State == PairState.Open && p.Reported && p.Votes.Any(v => v.Yes)
            || p.State == PairState.Merged && p.Votes.Any(v => !v.Yes && v.CreatedAt > p.DecidedAt));

    private static async Task<IResult> Count(AppDoomscrollDbContext db, CancellationToken ct) =>
        Results.Ok(new { Count = await Queue(db).CountAsync(ct) });

    private static async Task<IResult> Handle(AppDoomscrollDbContext db, CancellationToken ct, string view = "queue", int page = 1)
    {
        page = Math.Max(1, page);
        var query = view switch
        {
            "waiting" => db.DuplicatePairs.Where(p => p.State == PairState.Open && !p.Reported && p.Votes.Any()),
            "decided" => db.DuplicatePairs.Where(p => p.State == PairState.Merged || p.State == PairState.Rejected),
            _ => Queue(db),
        };
        var counted = query.Select(p => new
        {
            Pair = p,
            Yes = p.Votes.Count(v => v.Yes),
            No = p.Votes.Count(v => !v.Yes),
            DecidedBy = db.Users.Where(u => u.Id == p.DecidedById).Select(u => u.DisplayName).FirstOrDefault(),
            DisputedAfterMerge = p.State == PairState.Merged && p.Votes.Any(v => !v.Yes && v.CreatedAt > p.DecidedAt),
        });
        counted = view == "decided"
            ? counted.OrderByDescending(x => x.Pair.DecidedAt)
            : counted.OrderByDescending(x => x.Pair.Reported).ThenByDescending(x => x.Yes + x.No).ThenBy(x => x.Pair.CreatedAt);

        var total = await query.CountAsync(ct);
        var rows = await counted.Skip((page - 1) * PageSize).Take(PageSize).AsNoTracking().ToListAsync(ct);

        var workIds = rows.Where(r => r.Pair.Kind == MergeKind.Work).SelectMany(r => new[] { r.Pair.AId, r.Pair.BId }).ToList();
        var works = await db.Works.AsNoTracking().Where(w => workIds.Contains(w.Id))
            .Select(w => new Side(w.Id, w.Title, w.ArtistProfile.Artist.DisplayName, w.ThumbnailUrl, w.Url, w.Platform,
                w.MediaType, new List<SideLink> { new(w.Platform, w.Url) }))
            .ToDictionaryAsync(s => s.Id, ct);
        var artistIds = rows.Where(r => r.Pair.Kind == MergeKind.Artist).SelectMany(r => new[] { r.Pair.AId, r.Pair.BId }).ToList();
        var artists = (await db.Artists.AsNoTracking().Where(a => artistIds.Contains(a.Id))
                .Select(a => new
                {
                    a.Id, a.DisplayName,
                    Profiles = a.Profiles.Select(p => new { p.Platform, p.ProfileUrl, p.Handle, p.AvatarUrl }).ToList(),
                })
                .ToListAsync(ct))
            .ToDictionary(a => a.Id, a => new Side(a.Id, a.DisplayName,
                string.Join(" · ", a.Profiles.Where(p => p.Handle != null).Select(p => "@" + p.Handle)),
                a.Profiles.Select(p => p.AvatarUrl).FirstOrDefault(u => u != null),
                a.Profiles.Select(p => p.ProfileUrl).FirstOrDefault(), null, null,
                a.Profiles.Select(p => new SideLink(p.Platform, p.ProfileUrl)).ToList()));

        var items = new List<PairDto>();
        foreach (var r in rows)
        {
            var sides = r.Pair.Kind == MergeKind.Work ? works : artists;
            if (!sides.TryGetValue(r.Pair.AId, out var a) || !sides.TryGetValue(r.Pair.BId, out var b)) continue;
            items.Add(new PairDto(r.Pair.Id, r.Pair.Kind, r.Pair.State, r.Pair.Reported, r.Yes, r.No, r.Pair.CreatedAt,
                r.Pair.DecidedAt, r.DecidedBy, r.DisputedAfterMerge, a, b));
        }
        return Results.Ok(new Page<PairDto>(page, PageSize, total, items));
    }
}
