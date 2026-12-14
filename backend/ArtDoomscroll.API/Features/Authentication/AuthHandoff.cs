using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Authentication;

// Session handoff from the extension to the site:
// 1. the extension (signed in, bearer token) asks POST /auth/handoff for a one-time code;
// 2. it opens the site with the code in the URL fragment (#handoff=..., never sent to a server or in a Referer);
// 3. the site sends it to POST /auth/handoff/redeem and gets its own session: access token and refresh cookie,
//    as after POST /auth/google with cookie: true.
public static class AuthHandoff
{
    public record CreateResponse(string Code, DateTime ExpiresAt);
    public record RedeemRequest(string? Code);
    public record RedeemResponse(string AccessToken, DateTime AccessTokenExpiresAt);

    public static void Map(IEndpointRouteBuilder app)
    {
        // Requires the bearer token (fallback policy): the code is issued to the signed-in user only.
        app.MapPost("/auth/handoff", Create);
        app.MapPost("/auth/handoff/redeem", Redeem).AllowAnonymous();
    }

    private static IResult Create(ICurrentUser currentUser, HandoffCodes codes)
    {
        var (code, expiresAt) = codes.Create(currentUser.UserId);
        return Results.Ok(new CreateResponse(code, expiresAt));
    }

    // Any failure (no code, unknown, used, expired, user gone) is the same 401: the site falls back to its own
    // session or the sign-in page.
    private static async Task<IResult> Redeem(RedeemRequest req, HandoffCodes codes, AppDoomscrollDbContext db,
        HttpContext http, TokenService tokens, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.Code)) return Results.Unauthorized();

        var userId = codes.Redeem(req.Code);
        // An account scheduled for deletion gets no new session (its extension's access token may still be valid).
        if (userId is null || !await db.Users.AnyAsync(u => u.Id == userId && u.DeletionScheduledAt == null, ct))
        {
            return Results.Unauthorized();
        }

        var issued = tokens.Issue(userId.Value, await tokens.SiteSessionAsync(userId.Value, http.Request, ct));
        await db.SaveChangesAsync(ct);

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new RedeemResponse(issued.AccessToken, issued.AccessTokenExpiresAt));
    }
}
