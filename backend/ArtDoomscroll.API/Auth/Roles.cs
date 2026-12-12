using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Auth;

// Role checks (docs/duplicates.md, Roles). The role is read from the database on every request, not put in the
// token, so a role given or taken works at once.
public static class Roles
{
    // Makes this user the one admin (Admin:Email at sign-in); the previous admin, if any, becomes a moderator. A unique
    // index on the Admin role keeps it to one even if two sign-ins race: the second fails instead of making two.
    public static async Task MakeAdminAsync(AppDoomscrollDbContext db, Guid userId, CancellationToken ct)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(ct);
        await db.Users.Where(u => u.Role == Role.Admin && u.Id != userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, Role.Moderator), ct);
        await db.Users.Where(u => u.Id == userId)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, Role.Admin), ct);
        await transaction.CommitAsync(ct);
    }

    // Lets the endpoint run only for users with at least this role; others get 403.
    public static TBuilder RequireRole<TBuilder>(this TBuilder builder, Role role) where TBuilder : IEndpointConventionBuilder =>
        builder.AddEndpointFilter(async (context, next) =>
        {
            var services = context.HttpContext.RequestServices;
            var userId = services.GetRequiredService<ICurrentUser>().UserId;
            var db = services.GetRequiredService<AppDoomscrollDbContext>();
            var mine = await db.Users.Where(u => u.Id == userId).Select(u => (Role?)u.Role)
                .FirstOrDefaultAsync(context.HttpContext.RequestAborted);
            if (mine is null) return Results.Unauthorized();
            return mine >= role
                ? await next(context)
                : Results.Problem(statusCode: StatusCodes.Status403Forbidden, title: "Not allowed",
                    detail: $"This needs the {role} role.");
        });
}
