using System.Collections.Concurrent;
using System.Security.Cryptography;
using Microsoft.IdentityModel.Tokens;

namespace ArtDoomscroll.API.Auth;

// One-time codes that pass the extension's session to the site ("Open library" signs the site in).
// In memory: a code lives 60 seconds, so losing them on restart costs nothing, and the free Render plan runs one
// instance. With several instances this would have to move to the database.
public sealed class HandoffCodes(TimeProvider time)
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    private readonly ConcurrentDictionary<string, Entry> _codes = new();

    private sealed record Entry(Guid UserId, DateTime ExpiresAt);

    // A new random code for the user; only its hash is kept, like refresh tokens.
    public (string Code, DateTime ExpiresAt) Create(Guid userId)
    {
        var now = time.GetUtcNow().UtcDateTime;
        RemoveExpired(now);

        var code = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
        var expiresAt = now.Add(Lifetime);
        _codes[TokenService.Hash(code)] = new Entry(userId, expiresAt);
        return (code, expiresAt);
    }

    // The user the code was issued for, or null if it is unknown, used or expired.
    // TryRemove is atomic: of two requests with the same code only one gets the user.
    public Guid? Redeem(string code)
    {
        if (!_codes.TryRemove(TokenService.Hash(code), out var entry)) return null;
        return entry.ExpiresAt > time.GetUtcNow().UtcDateTime ? entry.UserId : null;
    }

    // Codes that were never redeemed (the tab was closed) are dropped on the next Create.
    private void RemoveExpired(DateTime now)
    {
        foreach (var (hash, entry) in _codes)
        {
            if (entry.ExpiresAt <= now) _codes.TryRemove(hash, out _);
        }
    }
}
