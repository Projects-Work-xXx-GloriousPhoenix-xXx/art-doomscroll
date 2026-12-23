using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Entities;

public class User : BaseEntity
{
    public required string DisplayName { get; set; }
    public required string Email { get; set; }
    public string? AvatarUrl { get; set; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    // Read from the database per request (Auth/Roles), never put in the token.
    public Role Role { get; set; } = Role.User;
    // Set by Settings → Delete account: when the account will be deleted (see AccountDeletion). Null otherwise.
    public DateTime? DeletionScheduledAt { get; set; }
    // What the library looked like at the last scan for possible duplicates (DuplicateScanner); null: never scanned.
    public string? DuplicatesScanKey { get; set; }
    // The extension's settings as it sent them (jsonb; see Features/Me/GetExtensionSettings), and when; null: none.
    public string? ExtensionSettings { get; set; }
    public DateTime? ExtensionSettingsUpdatedAt { get; set; }
    // The site's own settings, the same way (Features/Me/GetSiteSettings).
    public string? SiteSettings { get; set; }
    public DateTime? SiteSettingsUpdatedAt { get; set; }

    public ICollection<UserLogin> Logins { get; init; } = [];
    public ICollection<RefreshToken> RefreshTokens { get; init; } = [];
}
