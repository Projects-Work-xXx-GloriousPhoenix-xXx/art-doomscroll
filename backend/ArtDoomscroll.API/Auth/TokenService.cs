using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.JsonWebTokens;
using Microsoft.IdentityModel.Tokens;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

namespace ArtDoomscroll.API.Auth;

public record AuthTokens(string AccessToken, DateTime AccessTokenExpiresAt, string RefreshToken, DateTime RefreshTokenExpiresAt);

// A sign-in session: a new one on every sign-in, carried over by every refresh (see RefreshToken).
public record SessionInfo(Guid Id, DateTime StartedAt, string Client, string? UserAgent);

public sealed class TokenService(IOptions<JwtOptions> options, AppDoomscrollDbContext db, TimeProvider time)
{
    private readonly JwtOptions _jwt = options.Value;
    // The access token's claim with the session id (Settings → Sessions marks the current one).
    public const string SessionClaim = "sid";
    private const int MaxUserAgent = 512;

    public SessionInfo NewSession(string client, HttpRequest request) =>
        new(Guid.CreateVersion7(), time.GetUtcNow().UtcDateTime, client, UserAgent(request));

    // The same session after a refresh, with the browser's current User-Agent.
    public static SessionInfo Continue(RefreshToken token, string fallbackClient, HttpRequest request) =>
        new(token.SessionId, token.SessionStartedAt, token.Client ?? fallbackClient, UserAgent(request) ?? token.UserAgent);

    private static string? UserAgent(HttpRequest request)
    {
        var ua = request.Headers.UserAgent.ToString();
        return string.IsNullOrWhiteSpace(ua) ? null : ua.Length > MaxUserAgent ? ua[..MaxUserAgent] : ua;
    }

    public AuthTokens Issue(Guid userId, SessionInfo session)
    {
        var now = time.GetUtcNow().UtcDateTime;
        var accessExpiresAt = now.Add(_jwt.AccessTokenLifetime);
        var refreshExpiresAt = now.Add(_jwt.RefreshTokenLifetime);

        var refreshToken = Base64UrlEncoder.Encode(RandomNumberGenerator.GetBytes(32));
        db.RefreshTokens.Add(new RefreshToken
        {
            UserId = userId,
            TokenHash = Hash(refreshToken),
            ExpiresAt = refreshExpiresAt,
            CreatedAt = now,
            SessionId = session.Id,
            SessionStartedAt = session.StartedAt,
            Client = session.Client,
            UserAgent = session.UserAgent,
        });

        return new AuthTokens(CreateAccessToken(userId, session.Id, now, accessExpiresAt), accessExpiresAt, refreshToken, refreshExpiresAt);
    }
    public static string Hash(string refreshToken) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(refreshToken)));

    private string CreateAccessToken(Guid userId, Guid sessionId, DateTime issuedAt, DateTime expiresAt)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_jwt.SigningKey));
        var descriptor = new SecurityTokenDescriptor
        {
            Issuer = _jwt.Issuer,
            Audience = _jwt.Audience,
            Subject = new ClaimsIdentity([
                new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
                new Claim(SessionClaim, sessionId.ToString()),
            ]),
            Expires = expiresAt,
            SigningCredentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256),
            IssuedAt = issuedAt,
            NotBefore = issuedAt,
        };
        return new JsonWebTokenHandler().CreateToken(descriptor);
    }
}
