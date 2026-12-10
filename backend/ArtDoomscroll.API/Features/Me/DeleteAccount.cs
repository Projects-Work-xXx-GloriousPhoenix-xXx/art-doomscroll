using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Delete account. The body repeats the account's email as a confirmation, so a stray request cannot
// delete an account. Nothing is deleted yet: the account is scheduled for deletion AccountDeletion.GracePeriod
// ahead and every session is revoked (AccountDeleted: the next refresh says so, and clients do not sign back in
// silently). An access token already issued stays valid until it expires, at most 15 minutes. Signing in with
// Google before the date is refused with an offer to restore; after it, PurgeDeletedAccounts deletes the user row,
// which cascades to the library, sign-in links and refresh tokens.
public static class DeleteAccount
{
    public record Request(string? Email);
    public record Response(DateTime DeletionAt);

    public static void Map(IEndpointRouteBuilder app) => app.MapDelete("/me", Handle);
    private static async Task<IResult> Handle([FromBody] Request req, AppDoomscrollDbContext db,
        ICurrentUser currentUser, HttpContext http, TimeProvider time, CancellationToken ct)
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

        var now = time.GetUtcNow().UtcDateTime;
        var deletionAt = now + AccountDeletion.GracePeriod;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.DeletionScheduledAt, deletionAt), ct);
        await db.RefreshTokens
            .Where(t => t.UserId == currentUser.UserId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s
                .SetProperty(t => t.RevokedAt, now)
                .SetProperty(t => t.RevokedReason, RevokeReason.AccountDeleted), ct);
        await transaction.CommitAsync(ct);

        RefreshCookie.Delete(http.Response);
        return Results.Ok(new Response(deletionAt));
    }
}
