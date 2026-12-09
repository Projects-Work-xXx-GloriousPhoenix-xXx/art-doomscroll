using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Sessions → "Sign out of all other devices": ends every session but the current one (like EndSession
// for each). Returns how many were ended. currentKept is false only for an access token from before sessions
// existed (no sid): then every session is ended and the client should sign in again.
public static class EndOtherSessions
{
    public record Response(int Ended, bool CurrentKept);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/sessions/end-others", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, TimeProvider time,
        CancellationToken ct)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var current = currentUser.SessionId;
        var others = db.RefreshTokens.Where(t => t.UserId == currentUser.UserId && t.RevokedAt == null);
        if (current is not null) others = others.Where(t => t.SessionId != current);

        var ended = await others
            .Select(t => t.SessionId)
            .Distinct()
            .CountAsync(ct);
        await others.ExecuteUpdateAsync(s => s
            .SetProperty(t => t.RevokedAt, now)
            .SetProperty(t => t.RevokedReason, RevokeReason.SignedOutRemotely), ct);

        return Results.Ok(new Response(ended, current is not null));
    }
}
