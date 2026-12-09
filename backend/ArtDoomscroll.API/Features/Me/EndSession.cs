using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Sessions → Sign out on one session: revokes its refresh token. The device finds out at its next refresh
// (401 with reason "signedOutRemotely", so it does not sign back in by itself); its access token stays valid until
// it expires (at most 15 minutes). The current session can be ended too; the site signs out normally instead.
public static class EndSession
{
    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/me/sessions/{id:guid}", Handle);
    private static async Task<IResult> Handle(Guid id, AppDoomscrollDbContext db, ICurrentUser currentUser,
        TimeProvider time, CancellationToken ct)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var revoked = await db.RefreshTokens
            .Where(t => t.UserId == currentUser.UserId && t.SessionId == id && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.RevokedAt, now)
                .SetProperty(t => t.RevokedReason, RevokeReason.SignedOutRemotely), ct);

        return revoked == 0
            ? Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "Session not found",
                detail: $"No active session '{id}'.")
            : Results.NoContent();
    }
}
