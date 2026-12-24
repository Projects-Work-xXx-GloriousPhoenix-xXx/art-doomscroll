using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Images;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Catalog;

// Hashes catalog works' thumbnails and finds works that look the same (docs/duplicates.md, step 3). The database is
// the queue: works with HashedAt null, oldest first, a batch at a time; the backfill of the existing catalog is the
// same loop. Each new hash is compared with every hashed work (64-bit Hamming distance, in memory: thousands of works
// are milliseconds); close pairs of different catalog groups become ImageMatches. Several instances (Render and a
// local API on the shared database) take different batches.
public sealed class ImageHashWorker(IServiceScopeFactory scopes, IHttpClientFactory http, IOptions<HashOptions> options,
    TimeProvider time, ILogger<ImageHashWorker> log) : BackgroundService
{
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
                // Nothing left: look again later (new works keep coming in).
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
            // Claimed with a row lock: another instance (a local API on the same database) skips these.
            await using var transaction = await db.Database.BeginTransactionAsync(ct);
            var batch = await db.Works
                .FromSql($"""
                    SELECT * FROM "Works" WHERE "HashedAt" IS NULL ORDER BY "CreatedAt" LIMIT {o.BatchSize}
                    FOR UPDATE SKIP LOCKED
                    """)
                .ToListAsync(ct);
            if (batch.Count == 0) return 0;

            var client = http.CreateClient(GetImage.ClientName);
            foreach (var work in batch)
            {
                var hashes = await HashAsync(client, work.ThumbnailUrl, ct, retries: 2);
                work.PHash = hashes?.PHash;
                work.DHash = hashes?.DHash;
                // The first page is blank: the tile shows the page that was hashed.
                if (hashes?.LaterPage is { } page) work.ThumbnailUrl = PixivPages.At(WholePicture(work.ThumbnailUrl) ?? work.ThumbnailUrl, page) ?? work.ThumbnailUrl;
                work.HashedAt = time.GetUtcNow().UtcDateTime;
                // Be gentle with the image hosts.
                await Task.Delay(TimeSpan.FromMilliseconds(o.DelayMs), time, ct);
            }
            await db.SaveChangesAsync(ct);
            await transaction.CommitAsync(ct);

            var hashed = batch.Where(w => w.PHash is not null).ToList();
            var found = await MatchAsync(db, hashed, o, ct);
            log.LogInformation("Hashed {Count} work(s), {Failed} unreadable, {Matches} new match(es)",
                batch.Count, batch.Count - hashed.Count, found);
            return batch.Count;
        }
        catch (Exception e) when (e is not OperationCanceledException)
        {
            // A paused or unreachable database: try again later.
            log.LogWarning(e, "Hashing thumbnails failed");
            await Task.Delay(TimeSpan.FromSeconds(o.IdleSeconds), time, ct);
            return 0;
        }
    }

    // Null: no thumbnail, a host we do not fetch, a 4xx, a file that is not a picture, or a blank one. A failure that may pass (no
    // connection, a timeout, 429, 5xx) is tried again `retries` times, 2 s and then 5 s apart: the worker marks a
    // work unreadable for good, so one blip of the image host must not do it. Look-alikes (a request) does not wait.
    // A Pixiv crop: the whole picture is hashed instead; the crop only if there is none.
    // A blank picture (one flat color) is as good as none, or every two of them would match. Some Pixiv comics start with
    // a blank page: then the first of the next pages that is not (LaterPage: its number).
    internal static async Task<Found?> HashAsync(HttpClient client, string? url, CancellationToken ct, int retries = 0)
    {
        var whole = WholePicture(url);
        var blank = false;
        foreach (var link in new[] { whole, url }.OfType<string>())
        {
            if (await HashFileAsync(client, link, ct, retries) is not { } h) continue;
            if (!h.Blank) return new Found(h.PHash, h.DHash);
            blank = true;
        }
        for (var page = 1; blank && page <= MaxLaterPage; page++)
        {
            // No such page: the work has no more of them.
            if (PixivPages.At(whole ?? url, page) is not { } link || await HashFileAsync(client, link, ct, retries) is not { } h) break;
            if (!h.Blank) return new Found(h.PHash, h.DHash, page);
        }
        return null;
    }

    internal readonly record struct Found(long PHash, long DHash, int? LaterPage = null);

    private const int MaxLaterPage = 3;

    // Pixiv's thumbnail cropped by the author (a crop does not match copies of the picture) → the whole picture:
    // …/custom-thumb/img/…/1_p0_custom1200.jpg → …/img-master/img/…/1_p0_master1200.jpg. Null for any other link.
    internal static string? WholePicture(string? url) =>
        url is not null && url.StartsWith("https://i.pximg.net/", StringComparison.Ordinal)
            && url.Contains("/custom-thumb/") && url.Contains("_custom1200")
            ? url.Replace("/custom-thumb/", "/img-master/").Replace("_custom1200", "_master1200")
            : null;

    private static async Task<ImageHasher.Hashes?> HashFileAsync(HttpClient client, string? url,
        CancellationToken ct, int retries)
    {
        for (var attempt = 0; ; attempt++)
        {
            using var request = GetImage.CreateRequest(url);
            if (request is null) return null;
            var transient = false;
            try
            {
                using var response = await client.SendAsync(request, ct);
                if (response.IsSuccessStatusCode)
                {
                    var bytes = await response.Content.ReadAsByteArrayAsync(ct);
                    return ImageHasher.Compute(bytes);
                }
                transient = (int)response.StatusCode is 429 or >= 500;
            }
            catch (Exception e) when (e is HttpRequestException or TaskCanceledException && !ct.IsCancellationRequested)
            {
                transient = true;
            }
            if (!transient || attempt >= retries) return null;
            await Task.Delay(TimeSpan.FromSeconds(attempt == 0 ? 2 : 5), ct);
        }
    }

    private static async Task<int> MatchAsync(AppDoomscrollDbContext db, List<Work> hashed, HashOptions o, CancellationToken ct)
    {
        if (hashed.Count == 0) return 0;
        var all = await db.Works.AsNoTracking().Where(w => w.PHash != null)
            .Select(w => new { w.Id, Group = w.CatalogGroupId ?? w.Id, P = w.PHash!.Value, D = w.DHash!.Value })
            .ToListAsync(ct);
        var known = (await db.ImageMatches.Select(m => new { m.AId, m.BId }).ToListAsync(ct))
            .Select(m => (m.AId, m.BId)).ToHashSet();

        var added = 0;
        foreach (var w in hashed)
        {
            var group = w.CatalogGroupId ?? w.Id;
            foreach (var other in all)
            {
                if (other.Id == w.Id || other.Group == group) continue;
                var p = ImageHasher.Distance(w.PHash!.Value, other.P);
                if (p > o.MaxPDistance) continue;
                var d = ImageHasher.Distance(w.DHash!.Value, other.D);
                if (d > o.MaxDDistance) continue;
                var (a, b) = Votes.Order(w.Id, other.Id);
                if (!known.Add((a, b))) continue;
                db.ImageMatches.Add(new ImageMatch { AId = a, BId = b, PDistance = p, DDistance = d });
                added++;
            }
        }
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Another instance found the same pair at the same moment: it is stored already.
            return 0;
        }
        return added;
    }
}

// The "Hashes" settings (appsettings.json): thresholds tuned on the real library.
public sealed class HashOptions
{
    public const string SectionName = "Hashes";

    public bool Enabled { get; init; } = true;
    // The same picture: at most this many of 64 bits differ, in both hashes.
    public int MaxPDistance { get; init; } = 10;
    public int MaxDDistance { get; init; } = 12;
    public int BatchSize { get; init; } = 20;
    public int DelayMs { get; init; } = 300;
    public int IdleSeconds { get; init; } = 60;
    public int StartDelaySeconds { get; init; } = 30;
}
