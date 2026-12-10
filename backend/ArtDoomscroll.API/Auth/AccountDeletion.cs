namespace ArtDoomscroll.API.Auth;

// Settings → Delete account does not delete at once: the account is scheduled for deletion GracePeriod ahead and
// every session ends. Until then a sign-in with Google is refused with DeletionScheduledCode, and the site offers to
// restore the account (POST /auth/google with restore: true). PurgeDeletedAccounts deletes it once the date passes.
public static class AccountDeletion
{
    public static readonly TimeSpan GracePeriod = TimeSpan.FromDays(30);

    // "reason" in the 403 problem body of /auth/google: the account exists but is scheduled for deletion.
    public const string DeletionScheduledCode = "deletionScheduled";
    // "reason" in the 401 problem body of /auth/refresh: the session ended because the account was deleted.
    public const string AccountDeletedCode = "accountDeleted";

    public static IResult Scheduled(DateTime deletionAt) => Results.Problem(
        statusCode: StatusCodes.Status403Forbidden,
        title: "Account scheduled for deletion",
        detail: $"This account will be deleted on {deletionAt:yyyy-MM-dd}. Sign in on the site to restore it.",
        extensions: new Dictionary<string, object?>
        {
            ["reason"] = DeletionScheduledCode,
            ["deletionAt"] = deletionAt,
        });
}
