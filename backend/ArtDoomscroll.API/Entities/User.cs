namespace ArtDoomscroll.API.Entities;

public class User : BaseEntity
{
    public required string DisplayName { get; set; }
    public required string Email { get; set; }
    public string? AvatarUrl { get; set; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    // Set by Settings → Delete account: when the account will be deleted (see AccountDeletion). Null otherwise.
    public DateTime? DeletionScheduledAt { get; set; }

    public ICollection<UserLogin> Logins { get; init; } = [];
    public ICollection<RefreshToken> RefreshTokens { get; init; } = [];
}
