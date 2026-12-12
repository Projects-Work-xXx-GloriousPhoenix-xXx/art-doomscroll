using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Admin;

// The Users page (admins): everyone with their role, staff first, then the newest; search by name or email.
public static class ListUsers
{
    public record UserDto(Guid Id, string DisplayName, string Email, string? AvatarUrl, Role Role, DateTime CreatedAt,
        int WorkCount, int ArtistCount);

    public const int PageSize = 50;

    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/admin/users", Handle).RequireRole(Role.Admin);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, CancellationToken ct, string? search = null,
        Role? role = null, int page = 1)
    {
        page = Math.Max(1, page);
        var query = db.Users.AsNoTracking();
        if (role is { } r) query = query.Where(u => u.Role == r);
        var patterns = SqlLike.ContainsPatterns([search ?? ""]);
        if (patterns.Length > 0)
        {
            query = query.Where(u => patterns.Any(p => EF.Functions.ILike(u.DisplayName, p) || EF.Functions.ILike(u.Email, p)));
        }

        var total = await query.CountAsync(ct);
        var items = await query
            .OrderByDescending(u => u.Role == Role.Admin).ThenByDescending(u => u.Role == Role.Moderator)
            .ThenByDescending(u => u.CreatedAt)
            .Skip((page - 1) * PageSize).Take(PageSize)
            .Select(u => new UserDto(u.Id, u.DisplayName, u.Email, u.AvatarUrl, u.Role, u.CreatedAt,
                db.UserWorks.Count(w => w.UserId == u.Id), db.UserArtists.Count(a => a.UserId == u.Id)))
            .ToListAsync(ct);
        return Results.Ok(new Page<UserDto>(page, PageSize, total, items));
    }
}
