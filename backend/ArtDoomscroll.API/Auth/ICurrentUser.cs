namespace ArtDoomscroll.API.Auth;

public interface ICurrentUser
{
    Guid UserId { get; }
    // The session of the access token (its "sid" claim); null for tokens issued before sessions existed.
    Guid? SessionId { get; }
}
