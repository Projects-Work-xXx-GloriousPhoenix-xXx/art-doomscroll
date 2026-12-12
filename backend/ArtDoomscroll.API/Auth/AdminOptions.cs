namespace ArtDoomscroll.API.Auth;

// The admin: there is one, and only this setting makes them. A user signing in with Google with this (verified)
// email becomes the admin, and whoever was admin before becomes a moderator. Moderators are given on the site.
// Set in User Secrets locally and as Admin__Email on Render, never in appsettings.json (docs/deployment.md).
public sealed class AdminOptions
{
    public const string SectionName = "Admin";

    public string? Email { get; init; }

    public bool IsAdminEmail(string? email) =>
        !string.IsNullOrWhiteSpace(email) && !string.IsNullOrWhiteSpace(Email)
        && string.Equals(Email.Trim(), email.Trim(), StringComparison.OrdinalIgnoreCase);
}
