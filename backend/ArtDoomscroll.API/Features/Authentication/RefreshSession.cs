using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Authentication;

public static class RefreshSession
{
    // In the 401 problem body as "reason" when the session was ended from another device.
    public const string SignedOutRemotelyCode = "signedOutRemotely";

    public record Request(string? RefreshToken);
    public record Response(string AccessToken, DateTime AccessTokenExpiresAt, string? RefreshToken);
    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/auth/refresh", Handle).AllowAnonymous();
    private static async Task<IResult> Handle(Request? req, AppDoomscrollDbContext db, HttpContext http, TokenService tokens, TimeProvider time, CancellationToken ct)
    {
        var fromCookie = string.IsNullOrWhiteSpace(req?.RefreshToken);
        var refreshToken = fromCookie ? RefreshCookie.Read(http.Request) : req!.RefreshToken;
        if (string.IsNullOrWhiteSpace(refreshToken))
        {
            return Results.Unauthorized();
        }

        var hash = TokenService.Hash(refreshToken);
        var stored = await db.RefreshTokens.FirstOrDefaultAsync(t => t.TokenHash == hash, ct);
        if (stored is null) return Results.Unauthorized();

        var now = time.GetUtcNow().UtcDateTime;
        if (stored.RevokedAt is not null)
        {
            // Ended from another device (Settings → Sessions): tell the client, so it does not sign straight back in.
            if (stored.RevokedReason == RevokeReason.SignedOutRemotely)
            {
                return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Signed out",
                    detail: "This session was ended from another device.",
                    extensions: new Dictionary<string, object?> { ["reason"] = SignedOutRemotelyCode });
            }
            // The account was deleted in Settings (scheduled for deletion): likewise, no silent sign-in.
            if (stored.RevokedReason == RevokeReason.AccountDeleted)
            {
                return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "Account deleted",
                    detail: "This account is scheduled for deletion.",
                    extensions: new Dictionary<string, object?> { ["reason"] = AccountDeletion.AccountDeletedCode });
            }
            // A token that was already replaced is presented again: it may have been stolen. Revoke everything.
            // (Signed out or already revoked for reuse: just 401.)
            if (stored.RevokedReason is null or RevokeReason.Rotated)
            {
                await db.RefreshTokens
                    .Where(t => t.UserId == stored.UserId && t.RevokedAt == null)
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(t => t.RevokedAt, now)
                        .SetProperty(t => t.RevokedReason, RevokeReason.ReuseDetected), ct);
            }
            return Results.Unauthorized();
        }

        if (stored.ExpiresAt <= now) return Results.Unauthorized();

        stored.RevokedAt = now;
        stored.RevokedReason = RevokeReason.Rotated;
        var issued = tokens.Issue(stored.UserId,
            TokenService.Continue(stored, fromCookie ? SessionClient.Site : SessionClient.Extension, http.Request));
        await db.SaveChangesAsync(ct);

        if (!fromCookie)
        {
            return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, issued.RefreshToken));
        }

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }
}
