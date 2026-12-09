using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Delete account. The body repeats the account's email as a confirmation, so a stray request cannot
// delete an account. Deleting the user row removes everything of theirs: the database cascades to library
// entries, sign-in links and refresh tokens (every session ends at its next refresh; an access token already
// issued stays valid until it expires, at most 15 minutes, and finds nothing). The shared catalog of works and
// artists (public platform data) stays. Signing in with Google again creates a new, empty account.
public static class DeleteAccount
{
    public record Request(string? Email);

    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/me", Handle);
    private static async Task<IResult> Handle([FromBody] Request req, AppDoomscrollDbContext db,
        ICurrentUser currentUser, HttpContext http, CancellationToken ct)
    {
        var email = await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .Select(u => u.Email)
            .FirstOrDefaultAsync(ct);
        if (email is null) return Results.Unauthorized();

        if (!string.Equals(req.Email?.Trim(), email, StringComparison.OrdinalIgnoreCase))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["email"] = ["Type the account's email to confirm"],
            });
        }

        await db.Users.Where(u => u.Id == currentUser.UserId).ExecuteDeleteAsync(ct);
        RefreshCookie.Delete(http.Response);
        return Results.NoContent();
    }
}
