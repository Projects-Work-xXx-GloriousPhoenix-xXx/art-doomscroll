using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using Microsoft.Extensions.Options;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Merges;

// Merges artists of my library into one, as MergeWorks: their groups become one group, with the main given or the
// earliest saved one. Only my library changes; differing statuses are a conflict. Logged for undo.
public static class MergeArtists
{
    public record Request(Guid[]? ArtistIds, Guid? MainArtistId);
    public record Response(Guid MergeId, Guid GroupId, bool Conflict);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/merges/artists", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        IOptions<VoteOptions> votes, CancellationToken ct)
    {
        var ids = (req.ArtistIds ?? []).Distinct().ToList();
        if (ids.Count < 2)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["artistIds"] = ["Give at least two artists"],
            });
        }

        var result = await MergeAsync(db, currentUser.UserId, ids, req.MainArtistId, ct);
        // A merge by hand reports the pairs for the catalog (docs/duplicates.md, Votes).
        if (result is Ok<Response> ok)
        {
            await Votes.SyncAsync(db, currentUser.UserId, MergeKind.Artist, ids, reported: true, votes.Value, ct);
        }
        return result;
    }

    // The merge itself, shared with Same on a possible duplicate (Features/Duplicates) and catalog merges
    // (Features/Catalog, catalogMergeId set). ids: at least two, distinct. Votes are cast by the callers.
    internal static async Task<IResult> MergeAsync(AppDoomscrollDbContext db, Guid userId, List<Guid> ids,
        Guid? mainArtistId, CancellationToken ct, Guid? catalogMergeId = null)
    {
        var given = await db.UserArtists
            .Where(ua => ua.UserId == userId && ids.Contains(ua.ArtistId))
            .Select(ua => new { ua.ArtistId, Key = ua.GroupId ?? ua.ArtistId })
            .ToListAsync(ct);
        if (given.Count != ids.Count)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Artist not found",
                detail: "Some of the artists are not in your library.");
        }

        var keys = given.Select(g => g.Key).Distinct().ToList();
        if (keys.Count < 2)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "Already merged",
                detail: "These artists are already one artist in your library.");
        }

        var members = await db.UserArtists
            .Where(ua => ua.UserId == userId && keys.Contains(ua.GroupId ?? ua.ArtistId))
            .ToListAsync(ct);

        var main = mainArtistId is { } mainId && members.Any(m => m.ArtistId == mainId)
            ? members.First(m => m.ArtistId == mainId)
            : members.OrderBy(m => m.AddedAt).ThenBy(m => m.ArtistId).First();
        var groupId = main.ArtistId;

        var log = new MergeLog
        {
            UserId = userId,
            Kind = MergeKind.Artist,
            GroupId = groupId,
            CatalogMergeId = catalogMergeId,
            Items = members.Select(m => new MergeLogItem { ItemId = m.ArtistId, PreviousGroupId = m.GroupId }).ToList(),
        };
        foreach (var m in members)
        {
            m.GroupId = m.ArtistId == groupId ? null : groupId;
        }
        db.MergeLogs.Add(log);
        await db.SaveChangesAsync(ct);

        var conflict = members.Select(m => m.Status).Distinct().Count() > 1;
        return Results.Ok(new Response(log.Id, groupId, conflict));
    }
}
