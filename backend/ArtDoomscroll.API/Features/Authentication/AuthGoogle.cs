using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Google.Apis.Auth;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Authentication;

public static class AuthGoogle
{
    // CreateAccount: false for automatic sign-ins (the extension's silent one, the site's auto-select): they only
    // sign in to an existing account, so an account deleted in Settings is not recreated behind the user's back.
    // Restore: the account is scheduled for deletion (AccountDeletion) and the user chose to restore it; without it
    // such an account gets 403 { reason: "deletionScheduled", deletionAt } and no session.
    public record Request(string? IdToken, bool Cookie = false, bool CreateAccount = true, bool Restore = false);
    public record Response(string AccessToken, DateTime AccessTokenExpiresAt, string? RefreshToken);
    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/auth/google", Handle).AllowAnonymous();
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, HttpContext http, TokenService tokens, IOptions<GoogleOptions> google, IOptions<AdminOptions> admin, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(req.IdToken))
        {
            return Results.ValidationProblem(new Dictionary<string, string[]> { ["idToken"] = ["Required field"] });
        }

        var outcome = await SignInAsync(req.IdToken, req.Cookie, req.CreateAccount, req.Restore, db, http, tokens,
            google.Value, admin.Value, ct);
        switch (outcome)
        {
            case Outcome.InvalidToken:
                return Results.Unauthorized();
            case Outcome.NoAccount:
                return Results.Problem(statusCode: StatusCodes.Status401Unauthorized, title: "No account",
                    detail: "There is no account for this Google account yet; sign in with the button to create one.");
            case Outcome.DeletionScheduled scheduled:
                return AccountDeletion.Scheduled(scheduled.DeletionAt);
        }

        var issued = ((Outcome.SignedIn)outcome).Tokens;
        if (!req.Cookie)
        {
            return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, issued.RefreshToken));
        }

        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }

    internal abstract record Outcome
    {
        public sealed record SignedIn(AuthTokens Tokens) : Outcome;
        public sealed record InvalidToken : Outcome;
        public sealed record NoAccount : Outcome;
        public sealed record DeletionScheduled(DateTime DeletionAt) : Outcome;
    }

    // The sign-in itself, shared with AuthGoogleRedirect (iOS): checks the ID token, finds or creates the user and
    // starts a session (cookie: the site's, else the extension's). The caller sets the refresh cookie.
    internal static async Task<Outcome> SignInAsync(string idToken, bool cookie, bool createAccount, bool restore,
        AppDoomscrollDbContext db, HttpContext http, TokenService tokens, GoogleOptions google, AdminOptions admin,
        CancellationToken ct)
    {
        GoogleJsonWebSignature.Payload payload;
        try
        {
            payload = await GoogleJsonWebSignature.ValidateAsync(idToken,
                new GoogleJsonWebSignature.ValidationSettings { Audience = google.ClientIds });
        }
        catch (InvalidJwtException)
        {
            return new Outcome.InvalidToken();
        }

        var (sub, email, name, picture) = (payload.Subject, payload.Email, payload.Name, payload.Picture);

        var userLogin = await db.UserLogins
            .Include(ul => ul.User)
            .Where(ul => ul.Provider == "Google" && ul.ProviderKey == sub)
            .FirstOrDefaultAsync(ct);

        User user;
        if (userLogin is null && !createAccount)
        {
            return new Outcome.NoAccount();
        }
        if (userLogin is null)
        {
            var login = new UserLogin
            {
                Provider = "Google",
                ProviderKey = sub
            };

            user = new User
            {
                DisplayName = name ?? email,
                Email = email,
                AvatarUrl = picture,
                Logins = [login]
            };

            db.Users.Add(user);
        }
        else
        {
            user = userLogin.User;
            if (user.DeletionScheduledAt is { } deletionAt)
            {
                if (!restore) return new Outcome.DeletionScheduled(deletionAt);
                user.DeletionScheduledAt = null;
            }
            user.DisplayName = name ?? email;
            user.Email = email;
            user.AvatarUrl = picture;
        }

        // The site: the browser's session goes on if it is this user's (see SiteSessionAsync).
        var session = cookie
            ? await tokens.SiteSessionAsync(user.Id, http.Request, ct)
            : tokens.NewSession(SessionClient.Extension, http.Request);
        var issued = tokens.Issue(user.Id, session);
        await db.SaveChangesAsync(ct);

        // The admin is whoever Admin:Email names (docs/duplicates.md, Roles).
        if (payload.EmailVerified && admin.IsAdminEmail(email) && user.Role != Role.Admin)
        {
            await Roles.MakeAdminAsync(db, user.Id, ct);
        }

        return new Outcome.SignedIn(issued);
    }
}
