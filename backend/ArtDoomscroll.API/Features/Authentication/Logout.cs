using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Authentication;

public static class Logout
{
    public record Request(string? RefreshToken);
    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/auth/logout", Handle).AllowAnonymous();
    private static async Task<IResult> Handle(Request? req, AppDoomscrollDbContext db, HttpContext http, TimeProvider time, CancellationToken ct)
    {
        var refreshToken = string.IsNullOrWhiteSpace(req?.RefreshToken) ? RefreshCookie.Read(http.Request) : req!.RefreshToken;
        RefreshCookie.Delete(http.Response);
        if (string.IsNullOrWhiteSpace(refreshToken)) return Results.NoContent();

        var now = time.GetUtcNow().UtcDateTime;
        var hash = TokenService.Hash(refreshToken);
        await db.RefreshTokens
            .Where(t => t.TokenHash == hash && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.RevokedAt, now)
                .SetProperty(t => t.RevokedReason, RevokeReason.SignedOut), ct);

        return Results.NoContent();
    }
}
