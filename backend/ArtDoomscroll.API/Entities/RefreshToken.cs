namespace ArtDoomscroll.API.Entities;

// One token of a session. Every refresh replaces the token (rotation) but keeps the session: SessionId,
// SessionStartedAt, Client and UserAgent carry over, so the newest token's CreatedAt is the session's last activity.
public class RefreshToken : BaseEntity
{
    public Guid UserId { get; init; }
    public User User { get; init; } = null!;
    public required string TokenHash { get; init; }
    public DateTime ExpiresAt { get; init; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    public DateTime? RevokedAt { get; set; }
    // Why it was revoked (RevokeReason). Only a reuse of a Rotated token means theft (see RefreshSession);
    // null on rows from before this column, treated as Rotated.
    public string? RevokedReason { get; set; }

    public Guid SessionId { get; init; }
    public DateTime SessionStartedAt { get; init; }
    // SessionClient: who holds the session (site, extension, dev).
    public string? Client { get; init; }
    // The browser's User-Agent at the last refresh, shown in Settings → Sessions (browser and OS).
    public string? UserAgent { get; init; }
}

public static class RevokeReason
{
    public const string Rotated = "Rotated";
    public const string SignedOut = "SignedOut";
    public const string SignedOutRemotely = "SignedOutRemotely";
    public const string ReuseDetected = "ReuseDetected";
    public const string AccountDeleted = "AccountDeleted";
    // The site signed in again in the same browser (TokenService.SiteSessionAsync): the same session goes on with a
    // new token, or another account's session there ends. Presented again: a plain 401, no reuse alarm (a tab may
    // still have been refreshing with it).
    public const string Replaced = "Replaced";
}

public static class SessionClient
{
    public const string Site = "Site";
    public const string Extension = "Extension";
    public const string Dev = "Dev";
}