using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Authentication;

public static class AuthDev
{
    public record Response(string AccessToken, DateTime AccessTokenExpiresAt, string? RefreshToken);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/auth/dev", Handle).AllowAnonymous();

    private static async Task<IResult> Handle(AppDoomscrollDbContext db, TokenService tokens, HttpContext http,
        IOptions<AdminOptions> admin, CancellationToken ct, bool cookie = false)
    {
        // The dev user is never left scheduled for deletion: signing in restores it, as the site's Restore does.
        await db.Users
            .Where(u => u.Id == DevCurrentUser.DevUserId && u.DeletionScheduledAt != null)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.DeletionScheduledAt, (DateTime?)null), ct);
        // As Google sign-in: the dev user (dev@localhost) is the admin when Admin:Email names it, to test roles.
        if (admin.Value.IsAdminEmail("dev@localhost")) await Roles.MakeAdminAsync(db, DevCurrentUser.DevUserId, ct);
        var issued = tokens.Issue(DevCurrentUser.DevUserId, cookie
            ? await tokens.SiteSessionAsync(DevCurrentUser.DevUserId, http.Request, ct)
            : tokens.NewSession(SessionClient.Dev, http.Request));
        await db.SaveChangesAsync(ct);

        if (!cookie)
        {
            return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, issued.RefreshToken));
        }

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }
}
