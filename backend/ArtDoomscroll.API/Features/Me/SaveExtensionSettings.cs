using System.Text.Json;
using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Saves the extension's settings for the account (see GetExtensionSettings): a JSON object of at most 4 KB, stored
// as sent. The last save wins.
public static class SaveExtensionSettings
{
    public const int MaxLength = 4096;

    public record Request(JsonElement Settings);
    public record Response(DateTime UpdatedAt);
    public static void Map(IEndpointRouteBuilder app) => app.MapPut("/me/extension-settings", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        TimeProvider time, CancellationToken ct)
    {
        var json = req.Settings.ValueKind == JsonValueKind.Object ? req.Settings.GetRawText() : null;
        if (json is null)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["settings"] = ["Settings must be a JSON object."],
            });
        if (json.Length > MaxLength)
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["settings"] = [$"Settings cannot exceed {MaxLength} characters."],
            });

        var now = time.GetUtcNow().UtcDateTime;
        var updated = await db.Users
            .Where(u => u.Id == currentUser.UserId)
            .ExecuteUpdateAsync(s => s
                .SetProperty(u => u.ExtensionSettings, json)
                .SetProperty(u => u.ExtensionSettingsUpdatedAt, now), ct);

        return updated == 0 ? Results.Unauthorized() : Results.Ok(new Response(now));
    }
}
