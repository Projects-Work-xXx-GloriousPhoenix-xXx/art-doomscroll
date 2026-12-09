using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;

namespace ArtDoomscroll.API.Features.Authentication;

public static class AuthDev
{
    public record Response(string AccessToken, DateTime AccessTokenExpiresAt, string? RefreshToken);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/auth/dev", Handle).AllowAnonymous();

    private static async Task<IResult> Handle(AppDoomscrollDbContext db, TokenService tokens, HttpContext http,
        CancellationToken ct, bool cookie = false)
    {
        var issued = tokens.Issue(DevCurrentUser.DevUserId,
            tokens.NewSession(cookie ? SessionClient.Site : SessionClient.Dev, http.Request));
        await db.SaveChangesAsync(ct);

        if (!cookie)
        {
            return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, issued.RefreshToken));
        }

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }
}
