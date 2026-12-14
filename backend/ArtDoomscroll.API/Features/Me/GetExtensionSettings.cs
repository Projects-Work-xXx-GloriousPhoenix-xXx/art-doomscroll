using System.Text.Json;
using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// The extension's settings (hotkeys, where they are off, the queue's order, Undo time) kept with the account, so they
// follow it to another browser. Opaque to the server: the extension stores what differs from its defaults and checks
// it when reading. Null: never saved from any browser.
public static class GetExtensionSettings
{
    public record Response(JsonElement? Settings, DateTime? UpdatedAt);
    public static void Map(IEndpointRouteBuilder app) => app.MapGet("/me/extension-settings", Handle);
    private static async Task<IResult> Handle(AppDoomscrollDbContext db, ICurrentUser currentUser, CancellationToken ct)
    {
        var row = await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .Select(u => new { u.ExtensionSettings, u.ExtensionSettingsUpdatedAt })
            .FirstOrDefaultAsync(ct);
        if (row is null) return Results.Unauthorized();

        JsonElement? settings = row.ExtensionSettings is null
            ? null
            : JsonDocument.Parse(row.ExtensionSettings).RootElement.Clone();
        return Results.Ok(new Response(settings, row.ExtensionSettingsUpdatedAt));
    }
}
