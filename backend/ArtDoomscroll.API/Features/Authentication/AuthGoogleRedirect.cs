using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Authentication;

// Google sign-in on iPhone and iPad (docs/site.md, Sign in). Safari's tracking prevention breaks Google's popup, so
// there the site's button works in redirect mode: the page goes to Google, and Google posts the ID token here as a
// form (credential, g_csrf_token). The site is in development elsewhere (ng serve), so redirects go to the first of
// Cors:Origins, or this origin.
// - Signed in: the refresh cookie, then /library (the site refreshes its session from the cookie).
// - Scheduled for deletion: the ID token waits in a short-lived cookie (ad_restore, HttpOnly, 10 minutes), and
//   /sign-in?deletionScheduled=<date> offers to restore it: POST /auth/google/restore.
// - Anything else: /sign-in?signInError=1.
public static class AuthGoogleRedirect
{
    private const string RestoreCookie = "ad_restore";
    private const string RestorePath = "/api/auth/google";

    public static void Map(IEndpointRouteBuilder app)
    {
        app.MapPost("/auth/google/redirect", Redirect).AllowAnonymous();
        app.MapPost("/auth/google/restore", Restore).AllowAnonymous();
    }

    private static async Task<IResult> Redirect(HttpContext http, AppDoomscrollDbContext db, TokenService tokens,
        IOptions<GoogleOptions> google, IOptions<AdminOptions> admin, IConfiguration config, CancellationToken ct)
    {
        var site = config.GetSection("Cors:Origins").Get<string[]>()?.FirstOrDefault()?.TrimEnd('/') ?? "";
        if (!http.Request.HasFormContentType) return SeeOther(http, $"{site}/sign-in?signInError=1");
        var form = await http.Request.ReadFormAsync(ct);

        // Google's double-submit check: the g_csrf_token its script set on the site must come back in the form too,
        // so another site cannot post someone else's ID token here (signing the user in to that account).
        var csrfCookie = http.Request.Cookies["g_csrf_token"];
        var csrfField = form["g_csrf_token"].ToString();
        var credential = form["credential"].ToString();
        if (string.IsNullOrEmpty(csrfCookie) || csrfCookie != csrfField || string.IsNullOrEmpty(credential))
        {
            return SeeOther(http, $"{site}/sign-in?signInError=1");
        }

        var outcome = await AuthGoogle.SignInAsync(credential, cookie: true, createAccount: true, restore: false,
            db, http, tokens, google.Value, admin.Value, ct);
        switch (outcome)
        {
            case AuthGoogle.Outcome.SignedIn signedIn:
                RefreshCookie.Set(http.Response, signedIn.Tokens.RefreshToken, signedIn.Tokens.RefreshTokenExpiresAt);
                return SeeOther(http, $"{site}/library");
            case AuthGoogle.Outcome.DeletionScheduled scheduled:
                http.Response.Cookies.Append(RestoreCookie, credential, RestoreOptions(DateTime.UtcNow.AddMinutes(10)));
                var date = Uri.EscapeDataString(scheduled.DeletionAt.ToString("O"));
                return SeeOther(http, $"{site}/sign-in?deletionScheduled={date}");
            default:
                return SeeOther(http, $"{site}/sign-in?signInError=1");
        }
    }

    // The Restore button after a redirect sign-in: the ID token from ad_restore, as POST /auth/google with restore.
    private static async Task<IResult> Restore(HttpContext http, AppDoomscrollDbContext db, TokenService tokens,
        IOptions<GoogleOptions> google, IOptions<AdminOptions> admin, CancellationToken ct)
    {
        var idToken = http.Request.Cookies[RestoreCookie];
        http.Response.Cookies.Delete(RestoreCookie, RestoreOptions(null));
        if (string.IsNullOrEmpty(idToken)) return Results.Unauthorized();

        var outcome = await AuthGoogle.SignInAsync(idToken, cookie: true, createAccount: false, restore: true,
            db, http, tokens, google.Value, admin.Value, ct);
        if (outcome is not AuthGoogle.Outcome.SignedIn signedIn) return Results.Unauthorized();

        var issued = signedIn.Tokens;
        RefreshCookie.Set(http.Response, issued.RefreshToken, issued.RefreshTokenExpiresAt);
        return Results.Ok(new AuthGoogle.Response(issued.AccessToken, issued.AccessTokenExpiresAt, null));
    }

    // 303: the browser follows a form post's redirect with GET.
    private static IResult SeeOther(HttpContext http, string url)
    {
        http.Response.Headers.Location = url;
        return Results.StatusCode(StatusCodes.Status303SeeOther);
    }

    private static CookieOptions RestoreOptions(DateTime? expiresAt) => new()
    {
        HttpOnly = true,
        Secure = true,
        SameSite = SameSiteMode.Strict,
        Path = RestorePath,
        Expires = expiresAt,
        IsEssential = true,
    };
}
