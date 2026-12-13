using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.Extensions.Options;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Merges;

// Takes one source out of a merged artist of my library (docs/duplicates.md): it becomes an artist of its own again, with
// its status. If it was the main, the rest of the group gets a new main; one entry left is no group. Logged like a
// merge, so DELETE /me/merges/{id} puts it back.
public static class SplitArtist
{
    public record Response(Guid MergeId);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/artists/{id:guid}/split", Handle);
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var userId = currentUser.UserId;
        var entry = await db.UserArtists.FirstOrDefaultAsync(ua => ua.UserId == userId && ua.ArtistId == id, ct);
        if (entry is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Artist not found",
                detail: $"Artist '{id}' was not found in your library.");
        }

        var key = entry.GroupId ?? entry.ArtistId;
        var members = await db.UserArtists
            .Where(ua => ua.UserId == userId && (ua.GroupId ?? ua.ArtistId) == key)
            .Select(ua => new { Entry = ua })
            .ToListAsync(ct);
        if (members.Count < 2)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Not merged",
                detail: "This artist is not merged with another one.");
        }

        var log = new MergeLog
        {
            UserId = userId,
            Kind = MergeKind.ArtistSplit,
            GroupId = id,
            Items = members.Select(m => new MergeLogItem { ItemId = m.Entry.ArtistId, PreviousGroupId = m.Entry.GroupId })
                .ToList(),
        };

        entry.GroupId = null;
        var rest = members.Where(m => m.Entry.ArtistId != id).ToList();
        // The main went out: the earliest saved of the rest is the new one.
        var main = entry.ArtistId == key
            ? rest.OrderBy(m => m.Entry.AddedAt).ThenBy(m => m.Entry.ArtistId).First().Entry.ArtistId
            : key;
        foreach (var m in rest)
        {
            m.Entry.GroupId = rest.Count == 1 || m.Entry.ArtistId == main ? null : main;
        }

        db.MergeLogs.Add(log);
        await db.SaveChangesAsync(ct);
        // Apart again: my yes on these pairs is taken back.
        await Votes.SyncAsync(db, userId, MergeKind.Artist, log.Items.Select(i => i.ItemId).ToList(), reported: false,
            votes.Value, ct);
        return Results.Ok(new Response(log.Id));
    }
}
