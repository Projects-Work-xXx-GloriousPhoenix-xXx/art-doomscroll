using System.Net;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Images;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Unavailable;

// Looks for works whose picture is gone (deleted or hidden by the author; docs/unavailable.md): asks the image host
// for the thumbnail's headers, about once a month per work. "Not found" twice, some days apart, makes the work
// unavailable; a picture that is back clears it. The database is the queue (Work.PictureCheckAt); a batch is taken by
// moving its next check an hour ahead, so other instances skip it and no row stays locked during the requests.
public sealed class PictureCheckWorker(IServiceScopeFactory scopes, IHttpClientFactory http,
    IOptions<PictureCheckOptions> options, TimeProvider time, ILogger<PictureCheckWorker> log) : BackgroundService
{
    internal enum Answer { Found, Missing, Unknown }

    private record Claimed(Guid Id, string ThumbnailUrl, DateTime? PictureMissingSince);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var o = options.Value;
        if (!o.Enabled) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(o.StartDelaySeconds), time, stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                var done = await RunBatchAsync(stoppingToken);
                if (done == 0) await Task.Delay(TimeSpan.FromSeconds(o.IdleSeconds), time, stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task<int> RunBatchAsync(CancellationToken ct)
    {
        var o = options.Value;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDoomscrollDbContext>();
            var start = time.GetUtcNow().UtcDateTime;
            var lease = start.AddHours(1);
            var batch = await db.Database.SqlQuery<Claimed>($"""
                UPDATE "Works" SET "PictureCheckAt" = {lease}
                WHERE "Id" IN (
                    SELECT "Id" FROM "Works"
                    WHERE "ThumbnailUrl" IS NOT NULL AND ("PictureCheckAt" IS NULL OR "PictureCheckAt" <= {start})
                    ORDER BY "PictureCheckAt" LIMIT {o.BatchSize}
                    FOR UPDATE SKIP LOCKED)
                RETURNING "Id", "ThumbnailUrl", "PictureMissingSince"
                """).ToListAsync(ct);
            if (batch.Count == 0) return 0;

            var client = http.CreateClient(GetImage.ClientName);
            var missing = 0;
            foreach (var work in batch)
            {
                var (answer, url) = await CheckAsync(client, work.ThumbnailUrl, ct);
                var now = time.GetUtcNow().UtcDateTime;
                // Not if the work was saved with another thumbnail meanwhile.
                var row = db.Works.Where(w => w.Id == work.Id && w.ThumbnailUrl == work.ThumbnailUrl);
                switch (answer)
                {
                    case Answer.Found:
                        var next = now.AddDays(o.EveryDays);
                        await row.ExecuteUpdateAsync(u => u
                            .SetProperty(w => w.PictureCheckAt, next)
                            .SetProperty(w => w.PictureMissingSince, (DateTime?)null)
                            .SetProperty(w => w.PictureUnavailable, false)
                            .SetProperty(w => w.ThumbnailUrl, url), ct);
                        break;
                    case Answer.Missing:
                        missing++;
                        var since = work.PictureMissingSince ?? now;
                        var sure = now - since >= TimeSpan.FromDays(o.ConfirmDays);
                        var again = sure ? now.AddDays(o.EveryDays) : since.AddDays(o.ConfirmDays);
                        await row.ExecuteUpdateAsync(u => u
                            .SetProperty(w => w.PictureCheckAt, again)
                            .SetProperty(w => w.PictureMissingSince, since)
                            .SetProperty(w => w.PictureUnavailable, sure), ct);
                        break;
                    default:
                        // The host is down or refuses us: nothing learned, ask again tomorrow.
                        var tomorrow = now.AddDays(1);
                        await row.ExecuteUpdateAsync(u => u.SetProperty(w => w.PictureCheckAt, tomorrow), ct);
                        break;
                }
                await Task.Delay(TimeSpan.FromMilliseconds(o.DelayMs), time, ct);
            }
            log.LogInformation("Checked {Count} picture(s), {Missing} not found", batch.Count, missing);
            return batch.Count;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // A paused or unreachable database: try again later.
            log.LogWarning(e, "Checking pictures failed");
            await Task.Delay(TimeSpan.FromSeconds(o.IdleSeconds), time, ct);
            return 0;
        }
    }

    // Only the host's own "not found" (404, 410) means the picture is gone; a timeout, 403, 429 or 5xx says nothing.
    // A Pixiv crop the author removed, with the whole picture still there: found, by the whole picture's link.
    internal static async Task<(Answer Answer, string Url)> CheckAsync(HttpClient client, string url, CancellationToken ct)
    {
        var answer = await AskAsync(client, url, ct);
        if (answer != Answer.Missing || ImageHashWorker.WholePicture(url) is not { } whole) return (answer, url);
        answer = await AskAsync(client, whole, ct);
        return (answer, answer == Answer.Found ? whole : url);
    }

    private static async Task<Answer> AskAsync(HttpClient client, string url, CancellationToken ct)
    {
        using var request = GetImage.CreateRequest(url);
        if (request is null) return Answer.Unknown;
        request.Method = HttpMethod.Head;
        try
        {
            using var response = await client.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            return response.IsSuccessStatusCode ? Answer.Found
                : response.StatusCode is HttpStatusCode.NotFound or HttpStatusCode.Gone ? Answer.Missing
                : Answer.Unknown;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            return Answer.Unknown;
        }
    }
}

// The "PictureChecks" settings (appsettings.json).
public sealed class PictureCheckOptions
{
    public const string SectionName = "PictureChecks";

    public bool Enabled { get; init; } = true;
    public int EveryDays { get; init; } = 30;
    // The second "not found" must come at least this long after the first.
    public int ConfirmDays { get; init; } = 3;
    public int BatchSize { get; init; } = 20;
    public int DelayMs { get; init; } = 400;
    public int IdleSeconds { get; init; } = 600;
    public int StartDelaySeconds { get; init; } = 60;
}
