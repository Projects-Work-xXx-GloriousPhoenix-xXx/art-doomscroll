using System.Text.Json;
using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// The site's settings (infinite scroll on phones and on computers, the Library's grouping) kept with the account, so
// they are the same in every browser. Opaque to the server, as the extension's (GetExtensionSettings), and apart from
// them: each client replaces its own object. Null: never saved.
public static class GetSiteSettings
{
    public record Response(JsonElement? Settings, DateTime? UpdatedAt);
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/site-settings", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var row = await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .Select(u => new { u.SiteSettings, u.SiteSettingsUpdatedAt })
            .FirstOrDefaultAsync(ct);
        if (row is null) return Results.Unauthorized();

        JsonElement? settings = row.SiteSettings is null
            ? null
            : JsonDocument.Parse(row.SiteSettings).RootElement.Clone();
        return Results.Ok(new Response(settings, row.SiteSettingsUpdatedAt));
    }
}
