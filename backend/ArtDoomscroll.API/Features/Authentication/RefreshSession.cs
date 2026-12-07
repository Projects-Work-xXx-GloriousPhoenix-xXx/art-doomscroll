using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Authentication;

public static class RefreshSession
{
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
            await db.RefreshTokens
                .Where(t => t.UserId == stored.UserId && t.RevokedAt == null)
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, now), ct);
            return Results.Unauthorized();
        }

        if (stored.ExpiresAt <= now) return Results.Unauthorized();

        stored.RevokedAt = now;
        var issued = tokens.Issue(stored.UserId);
        await db.SaveChangesAsync(ct);

        if (!fromCookie)
        {
            return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, issued.RefreshToken));
        }

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }
}
