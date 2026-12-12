using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

public static class GetMe
{
    // Role: what the site shows beyond the library (Users for admins); the server checks it again on every request.
    public record Response(Guid Id, string DisplayName, string Email, string? AvatarUrl, DateTime CreatedAt, Role Role);
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var me = await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .Select(u => new Response(u.Id, u.DisplayName, u.Email, u.AvatarUrl, u.CreatedAt, u.Role))
            .FirstOrDefaultAsync(ct);

        return me is null
            ? Results.Unauthorized()
            : Results.Ok(me);
    }
}
