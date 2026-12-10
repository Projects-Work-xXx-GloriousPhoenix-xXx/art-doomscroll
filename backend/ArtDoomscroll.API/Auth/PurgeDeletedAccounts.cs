using ArtDoomscroll.API.Data;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Auth;

// Deletes the accounts whose deletion date has passed (see AccountDeletion): a minute after startup, then every
// six hours. Deleting the user row cascades to the library, sign-in links and refresh tokens; the shared catalog
// of works and artists stays. The Render service is kept awake (docs/deployment.md), so the timer keeps running;
// a sleeping server only delays the deletion until its next start.
public sealed class PurgeDeletedAccounts(IServiceScopeFactory scopes, TimeProvider time, ILogger<PurgeDeletedAccounts> log)
    : BackgroundService
{
    private static readonly TimeSpan FirstRun = TimeSpan.FromMinutes(1);
    private static readonly TimeSpan Interval = TimeSpan.FromHours(6);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        try
        {
            await Task.Delay(FirstRun, time, stoppingToken);
            using var timer = new PeriodicTimer(Interval, time);
            do
            {
                await PurgeOnce(stoppingToken);
            } while (await timer.WaitForNextTickAsync(stoppingToken));
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task PurgeOnce(CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDoomscrollDbContext>();
            var now = time.GetUtcNow().UtcDateTime;
            var deleted = await db.Users
                .Where(u => u.DeletionScheduledAt != null && u.DeletionScheduledAt <= now)
                .ExecuteDeleteAsync(ct);
            if (deleted > 0) log.LogInformation("Deleted {Count} account(s) scheduled for deletion", deleted);
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // A paused or unreachable database: try again at the next tick.
            log.LogWarning(e, "Purging accounts scheduled for deletion failed");
        }
    }
}
