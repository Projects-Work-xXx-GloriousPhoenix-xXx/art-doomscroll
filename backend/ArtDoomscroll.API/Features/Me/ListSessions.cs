using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Sessions: where the user is signed in. A session is alive while it has an unrevoked, unexpired refresh
// token; its last activity is that token's creation (the last refresh, or the sign-in). The current session (the
// access token's sid) comes first, then the most recently active.
public static class ListSessions
{
    public record Session(Guid Id, string? Client, string? UserAgent, DateTime StartedAt, DateTime LastActiveAt, bool Current);

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/sessions", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, TimeProvider time,
        CancellationToken ct)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var tokens = await db.RefreshTokens
            .Where(t => t.UserId == currentUser.UserId && t.RevokedAt == null && t.ExpiresAt > now)
            .Select(t => new { t.SessionId, t.Client, t.UserAgent, t.SessionStartedAt, t.CreatedAt })
            .ToListAsync(ct);

        var current = currentUser.SessionId;
        var sessions = tokens
            .GroupBy(t => t.SessionId)
            .Select(g => g.MaxBy(t => t.CreatedAt)!)
            .Select(t => new Session(t.SessionId, t.Client, t.UserAgent, t.SessionStartedAt, t.CreatedAt, t.SessionId == current))
            .OrderByDescending(s => s.Current)
            .ThenByDescending(s => s.LastActiveAt)
            .ToList();
        return Results.Ok(sessions);
    }
}
