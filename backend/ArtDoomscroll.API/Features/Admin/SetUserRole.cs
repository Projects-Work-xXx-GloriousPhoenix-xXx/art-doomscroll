using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Admin;

// Makes a user a moderator or takes it back (the admin). The admin role is not given here: there is one admin, named
// by the Admin:Email setting (AuthGoogle), so the admin's own row and Admin as a value are refused.
public static class SetUserRole
{
    public record Request(Role? Role);

    public static void Map(IEndpointRouteBuilder app) =>
        app.MapPatch("/admin/users/{id:guid}/role", Handle).RequireRole(Role.Admin);

    private static async Task<IResult> Handle(Guid id, Request req, AppDoomscrollDbContext db, CancellationToken ct)
    {
        if (req.Role is not ({ } role and (Role.User or Role.Moderator)))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["role"] = ["Give User or Moderator"] });
        }

        var current = await db.Users.Where(u => u.Id == id).Select(u => (Role?)u.Role).FirstOrDefaultAsync(ct);
        if (current is null)
        {
            return Results.Problem(statusCode: StatusCodes.Status404NotFound, title: "User not found",
                detail: $"User '{id}' was not found.");
        }
        if (current == Role.Admin)
        {
            return Results.Problem(statusCode: StatusCodes.Status409Conflict, title: "The admin",
                detail: "The admin's role is set by the Admin:Email setting, not here.");
        }

        await db.Users.Where(u => u.Id == id && u.Role != Role.Admin)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Role, role), ct);
        return Results.NoContent();
    }
}
