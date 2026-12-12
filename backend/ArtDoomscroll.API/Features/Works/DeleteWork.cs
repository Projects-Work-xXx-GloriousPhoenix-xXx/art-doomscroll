using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

// Removes one source from my library (the extension: this post); ?group=true removes the whole merged work (the
// site's tile). The rest of a group stays merged, with a new main if the main went.
public static class DeleteWork
{
    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/works/{id:guid}", Handle);
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct,
        bool group = false)
    {
        var userWork = await db.UserWorks
            .Where(uw => uw.UserId == currentUser.UserId && uw.WorkId == id)
            .FirstOrDefaultAsync(ct);
        if (userWork is null)
        {
            return Results.Problem(
                statusCode: StatusCodes.Status404NotFound,
                title: "Work not found",
                detail: $"Work with id '{id}' was not found in your library."
            );
        }
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        var key = userWork.GroupId ?? userWork.WorkId;
        var removed = group
            ? await db.UserWorks
                .Where(uw => uw.UserId == currentUser.UserId && (uw.GroupId ?? uw.WorkId) == key)
                .ToListAsync(ct)
            : [userWork];
        db.UserWorks.RemoveRange(removed);
        await db.SaveChangesAsync(ct);
        await LibraryGroups.RepairWorkGroupsAsync(db, currentUser.UserId, removed.Select(uw => uw.WorkId).ToList(), ct);
        await transaction.CommitAsync(ct);
        return Results.NoContent();
    }
}
