using System.Threading.Channels;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace ArtDoomscroll.API.Features.Categories;

// Gives works their categories by tags (docs/categories.md). Two steps, both with the database as the queue: read the
// tags of works that have none (Tags null; works saved for later first, then the newest), and turn tags into
// categories (CategorizedAt null), asking the dictionary once per unknown tag. A saved work wakes it (TagSignal).
public sealed class TagWorker(IServiceScopeFactory scopes, IHttpClientFactory http, IOptions<TagOptions> options,
    TagSignal signal, TimeProvider time, ILogger<TagWorker> log) : BackgroundService
{
    public const string ClientName = "tags";

    private record Claimed(Guid Id, string Platform, string ExternalId);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var o = options.Value;
        if (!o.Enabled) return;
        try
        {
            await Task.Delay(TimeSpan.FromSeconds(o.StartDelaySeconds), time, stoppingToken);
            while (!stoppingToken.IsCancellationRequested)
            {
                // Categories first: a work the extension just sent with its tags does not wait for the backfill.
                if (await RunAsync(CategorizeAsync, stoppingToken) + await RunAsync(ReadTagsAsync, stoppingToken) == 0)
                    await signal.WaitAsync(TimeSpan.FromSeconds(o.IdleSeconds), stoppingToken);
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
        {
        }
    }

    private async Task<int> RunAsync(Func<AppDoomscrollDbContext, CancellationToken, Task<int>> step, CancellationToken ct)
    {
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            return await step(scope.ServiceProvider.GetRequiredService<AppDoomscrollDbContext>(), ct);
        }
        catch (Exception e) when (e is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            // A paused database, or Danbooru does not answer: try again later.
            log.LogWarning(e, "Sorting works into categories failed");
            return 0;
        }
    }

    // One small batch, claimed by moving its next check an hour ahead (as PictureCheckWorker).
    private async Task<int> ReadTagsAsync(AppDoomscrollDbContext db, CancellationToken ct)
    {
        var o = options.Value;
        var start = time.GetUtcNow().UtcDateTime;
        var lease = start.AddHours(1);
        var platforms = SiteTags.Platforms.Select(p => p.ToString()).ToArray();
        var batch = await db.Database.SqlQuery<Claimed>($"""
            UPDATE "Works" SET "TagsCheckAt" = {lease}
            WHERE "Id" IN (
                SELECT w."Id" FROM "Works" w
                WHERE w."CategorizedAt" IS NULL AND w."Tags" IS NULL AND w."Platform" = ANY({platforms})
                    AND (w."TagsCheckAt" IS NULL OR w."TagsCheckAt" <= {start})
                ORDER BY EXISTS (SELECT 1 FROM "UserWorks" uw WHERE uw."WorkId" = w."Id" AND uw."Status" = 'Queued') DESC,
                    w."CreatedAt" DESC
                LIMIT {o.BatchSize}
                FOR UPDATE OF w SKIP LOCKED)
            RETURNING "Id", "Platform", "ExternalId"
            """).ToListAsync(ct);

        var client = http.CreateClient(ClientName);
        var read = 0;
        var refusedBy = new HashSet<Platform>();
        foreach (var work in batch)
        {
            var platform = Enum.Parse<Platform>(work.Platform);
            // It refused one already: the rest of this batch tomorrow as well.
            var tags = refusedBy.Contains(platform) ? null : await SiteTags.ReadAsync(client, platform, work.ExternalId, ct);
            var row = db.Works.Where(w => w.Id == work.Id && w.Tags == null);
            if (tags is not null)
            {
                read++;
                await row.ExecuteUpdateAsync(u => u.SetProperty(w => w.Tags, tags).SetProperty(w => w.TagsCheckAt, (DateTime?)null), ct);
            }
            else
            {
                refusedBy.Add(platform);
                var tomorrow = time.GetUtcNow().UtcDateTime.AddDays(1);
                await row.ExecuteUpdateAsync(u => u.SetProperty(w => w.TagsCheckAt, tomorrow), ct);
            }
            await Task.Delay(TimeSpan.FromMilliseconds(o.DelayMs), time, ct);
        }
        if (batch.Count > 0) log.LogInformation("Read the tags of {Read} of {Count} work(s)", read, batch.Count);
        return read;
    }

    private async Task<int> CategorizeAsync(AppDoomscrollDbContext db, CancellationToken ct)
    {
        var o = options.Value;
        var batch = await db.Works.AsNoTracking()
            .Where(w => w.CategorizedAt == null && w.Tags != null)
            .OrderByDescending(w => w.CreatedAt)
            .Take(o.CategorizeBatchSize)
            .Select(w => new { w.Id, Tags = w.Tags! })
            .ToListAsync(ct);
        if (batch.Count == 0) return 0;

        var names = batch.SelectMany(w => w.Tags).Distinct().ToList();
        var known = await db.TagNames.Where(t => names.Contains(t.Name)).Select(t => t.Name).ToListAsync(ct);
        var client = http.CreateClient(ClientName);
        foreach (var chunk in names.Except(known).Chunk(TagDictionary.ChunkSize))
        {
            await LearnAsync(db, await TagDictionary.LookUpAsync(client, chunk, ct), ct);
            await Task.Delay(TimeSpan.FromMilliseconds(o.DelayMs), time, ct);
        }
        foreach (var work in batch) await WorkTags.ApplyAsync(db, work.Id, work.Tags, ct);
        return batch.Count;
    }

    // Another instance may learn the same tag at the same time.
    private static async Task LearnAsync(AppDoomscrollDbContext db, Dictionary<string, TagDictionary.Meaning?> meanings, CancellationToken ct)
    {
        foreach (var (name, meaning) in meanings)
        {
            Guid? categoryId = null;
            if (meaning is not null)
            {
                var id = Guid.CreateVersion7();
                var kind = meaning.Kind.ToString();
                var label = meaning.Name.Length > Category.MaxNameLength ? meaning.Name[..Category.MaxNameLength] : meaning.Name;
                await db.Database.ExecuteSqlAsync($"""
                    INSERT INTO "Categories" ("Id", "Kind", "Name", "Key") VALUES ({id}, {kind}, {label}, {meaning.Key})
                    ON CONFLICT ("Key") DO NOTHING
                    """, ct);
                categoryId = await db.Categories.Where(c => c.Key == meaning.Key).Select(c => c.Id).FirstAsync(ct);
            }
            await db.Database.ExecuteSqlAsync($"""
                INSERT INTO "TagNames" ("Name", "CategoryId", "CheckedAt") VALUES ({name}, {categoryId}, now())
                ON CONFLICT ("Name") DO NOTHING
                """, ct);
        }
    }
}

// Wakes the worker: a work was saved.
public sealed class TagSignal
{
    private readonly Channel<bool> _channel = Channel.CreateBounded<bool>(new BoundedChannelOptions(1) { FullMode = BoundedChannelFullMode.DropWrite });

    public void Set() => _channel.Writer.TryWrite(true);

    public async Task WaitAsync(TimeSpan timeout, CancellationToken ct)
    {
        using var timer = CancellationTokenSource.CreateLinkedTokenSource(ct);
        timer.CancelAfter(timeout);
        try
        {
            await _channel.Reader.ReadAsync(timer.Token);
        }
        catch (OperationCanceledException) when (!ct.IsCancellationRequested)
        {
        }
    }
}

// The "Tags" settings (appsettings.json).
public sealed class TagOptions
{
    public const string SectionName = "Tags";

    public bool Enabled { get; init; } = true;
    public int BatchSize { get; init; } = 10;
    public int CategorizeBatchSize { get; init; } = 50;
    public int DelayMs { get; init; } = 1000;
    public int IdleSeconds { get; init; } = 600;
    public int StartDelaySeconds { get; init; } = 20;
}
