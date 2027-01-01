using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Categories;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Me;

// Settings → Import: reads a file made by ExportLibrary back into the user's library. A merge, never a replace:
// works and artists missing from the library are added (with their statuses, notes and dates from the file);
// ones already there keep the user's status, unless preferNewer is set and the file's entry was updated later.
// Works and artists missing from the shared catalog are created from the file's public platform data; existing
// catalog rows are not changed. dryRun: the same import, rolled back (the preview before confirming).
// One transaction: the whole file or nothing. Entries without the required fields are skipped and counted.
public static class ImportLibrary
{
    public const int MaxItems = 20_000;

    // Lenient mirror of ExportLibrary.Response: everything nullable, validated per entry.
    public record Request(int? Version, List<FileWork?>? Works, List<FileArtist?>? Artists);
    public record FileWork(Platform? Platform, string? ExternalId, string? Url, string? Title, string? ThumbnailUrl,
        WorkStatus? Status, DateTime? AddedAt, DateTime? UpdatedAt, FileWorkArtist? Artist,
        MediaType? MediaType = null, // optional: files from before it was exported have none (Image)
        DateTime? PublishedAt = null, // optional: when the work was posted (Import from X sends it)
        string?[]? Tags = null, // optional: the site's tags (the extension's imports)
        List<FileCategory?>? Categories = null); // optional: my changes to its categories
    public record FileCategory(string? Name, string? Key, bool Removed = false);
    // AvatarUrl: optional, files from before it was exported have none.
    public record FileWorkArtist(string? ExternalId, string? ProfileUrl, string? Handle, string? DisplayName,
        string? AvatarUrl = null);
    public record FileArtist(string? DisplayName, ArtistStatus? Status, string? Note, DateTime? AddedAt,
        DateTime? UpdatedAt, List<FileProfile?>? Profiles);
    public record FileProfile(Platform? Platform, string? ExternalId, string? ProfileUrl, string? Handle, string? DisplayName,
        string? AvatarUrl = null);

    public record Counts(int Added, int Updated, int Unchanged, int Skipped);
    public record Response(bool DryRun, Counts Works, Counts Artists);

    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/me/import", Handle);

    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser,
        TimeProvider time, TagSignal tagSignal, CancellationToken ct, bool preferNewer = false, bool dryRun = false)
    {
        // Files exported before the version field existed have none but are version 1; they must still list
        // works or artists, so an arbitrary JSON object is not taken for an empty export.
        var version = req.Version ?? (req.Works is null && req.Artists is null ? null : 1);
        if (version != ExportLibrary.FormatVersion)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["version"] = [$"Not an art-doomscroll export (version {ExportLibrary.FormatVersion} expected)"],
            });
        }
        var fileWorks = req.Works ?? [];
        var fileArtists = req.Artists ?? [];
        if (fileWorks.Count + fileArtists.Count > MaxItems)
        {
            return Results.ValidationProblem(new Dictionary<string, string[]>
            {
                ["works"] = [$"Too many entries: at most {MaxItems} works and artists together"],
            });
        }

        var userId = currentUser.UserId;
        var now = time.GetUtcNow().UtcDateTime;
        await using var transaction = await db.Database.BeginTransactionAsync(ct);

        // Valid entries, one per key (the last one wins if the file repeats a work or a profile).
        var works = fileWorks
            .Where(w => w is { Platform: not null, Artist: not null }
                && !string.IsNullOrWhiteSpace(w.ExternalId) && !string.IsNullOrWhiteSpace(w.Url)
                && !string.IsNullOrWhiteSpace(w.Artist.ExternalId) && !string.IsNullOrWhiteSpace(w.Artist.ProfileUrl))
            .Select(w => w!)
            .GroupBy(w => (w.Platform!.Value, w.ExternalId!))
            .Select(g => g.Last())
            .ToList();
        var artists = fileArtists
            .Select(a => a is null ? null : a with { Profiles = ValidProfiles(a.Profiles) })
            .Where(a => a is not null && a.Profiles!.Count > 0)
            .Select(a => a!)
            .ToList();

        // The catalog profiles the file refers to, loaded in one query per platform; missing ones are created.
        var profileKeys = works.Select(w => (w.Platform!.Value, w.Artist!.ExternalId!))
            .Concat(artists.SelectMany(a => a.Profiles!.Select(p => (p!.Platform!.Value, p.ExternalId!))))
            .ToHashSet();
        var profiles = new Dictionary<(Platform, string), ArtistProfile>();
        foreach (var group in profileKeys.GroupBy(k => k.Item1))
        {
            var ids = group.Select(k => k.Item2).ToList();
            var found = await db.ArtistProfiles
                .Where(p => p.Platform == group.Key && ids.Contains(p.ExternalId))
                .ToListAsync(ct);
            foreach (var p in found) profiles[(p.Platform, p.ExternalId)] = p;
        }

        // Artists first: an exported artist with several profiles stays one artist. Its missing profiles join the
        // artist of a profile that exists, or a new artist.
        var artistCounts = new Tally();
        var userArtists = await db.UserArtists.Where(ua => ua.UserId == userId).ToDictionaryAsync(ua => ua.ArtistId, ct);
        artistCounts.Skipped = fileArtists.Count - artists.Count;
        var seenArtists = new HashSet<Guid>();
        foreach (var fileArtist in artists)
        {
            var fileProfiles = fileArtist.Profiles!.Select(p => p!).ToList();
            var existing = fileProfiles
                .Select(p => profiles.GetValueOrDefault((p.Platform!.Value, p.ExternalId!)))
                .FirstOrDefault(p => p is not null);
            var artistId = existing?.ArtistId;
            Artist? newArtist = null;
            if (artistId is null)
            {
                newArtist = new Artist { DisplayName = Name(fileArtist.DisplayName, fileProfiles[0]) };
                db.Artists.Add(newArtist);
                artistId = newArtist.Id;
            }
            foreach (var fp in fileProfiles)
            {
                // Known profile: only fill a missing avatar (a profile saved from a page without one, or an import).
                if (profiles.TryGetValue((fp.Platform!.Value, fp.ExternalId!), out var known))
                {
                    known.AvatarUrl ??= fp.AvatarUrl;
                    continue;
                }
                var profile = NewProfile(fp.Platform!.Value, fp.ExternalId!, fp.ProfileUrl!, fp.Handle, fp.DisplayName, fp.AvatarUrl);
                profile.ArtistId = artistId.Value;
                db.ArtistProfiles.Add(profile);
                profiles[(profile.Platform, profile.ExternalId)] = profile;
            }

            if (!seenArtists.Add(artistId.Value))
            {
                artistCounts.Unchanged++; // two entries of the file are one artist here
                continue;
            }
            if (userArtists.TryGetValue(artistId.Value, out var userArtist))
            {
                if (preferNewer && fileArtist.UpdatedAt > userArtist.UpdatedAt)
                {
                    userArtist.Status = fileArtist.Status ?? userArtist.Status;
                    userArtist.Note = fileArtist.Note ?? userArtist.Note;
                    userArtist.UpdatedAt = fileArtist.UpdatedAt.Value;
                    artistCounts.Updated++;
                }
                else artistCounts.Unchanged++;
                continue;
            }
            var added = new UserArtist
            {
                UserId = userId,
                ArtistId = artistId.Value,
                Status = fileArtist.Status ?? ArtistStatus.Queued,
                Note = fileArtist.Note,
                AddedAt = fileArtist.AddedAt ?? now,
                UpdatedAt = fileArtist.UpdatedAt ?? fileArtist.AddedAt ?? now,
            };
            db.UserArtists.Add(added);
            userArtists[artistId.Value] = added;
            artistCounts.Added++;
        }

        // Works: the profile of each (created above or here with a new artist of its own), then the catalog work.
        var catalog = new Dictionary<(Platform, string), Work>();
        foreach (var group in works.GroupBy(w => w.Platform!.Value))
        {
            var ids = group.Select(w => w.ExternalId!).ToList();
            var found = await db.Works.Where(w => w.Platform == group.Key && ids.Contains(w.ExternalId)).ToListAsync(ct);
            foreach (var w in found) catalog[(w.Platform, w.ExternalId)] = w;
        }
        var userWorks = await db.UserWorks.Where(uw => uw.UserId == userId).ToDictionaryAsync(uw => uw.WorkId, ct);

        var workCounts = new Tally { Skipped = fileWorks.Count - works.Count };
        foreach (var fileWork in works)
        {
            var platform = fileWork.Platform!.Value;
            if (!catalog.TryGetValue((platform, fileWork.ExternalId!), out var work))
            {
                var a = fileWork.Artist!;
                if (!profiles.TryGetValue((platform, a.ExternalId!), out var profile))
                {
                    profile = NewProfile(platform, a.ExternalId!, a.ProfileUrl!, a.Handle, a.DisplayName, a.AvatarUrl);
                    var artist = new Artist { DisplayName = profile.DisplayName ?? profile.Handle ?? a.ExternalId!, Profiles = [profile] };
                    db.Artists.Add(artist);
                    profiles[(platform, profile.ExternalId)] = profile;
                }
                else profile.AvatarUrl ??= a.AvatarUrl;
                work = new Work
                {
                    Platform = platform,
                    ExternalId = fileWork.ExternalId!,
                    Url = fileWork.Url!,
                    Title = PlainText.From(fileWork.Title),
                    ThumbnailUrl = fileWork.ThumbnailUrl,
                    MediaType = fileWork.MediaType ?? MediaType.Image,
                    PublishedAt = fileWork.PublishedAt,
                    ArtistProfile = profile,
                };
                db.Works.Add(work);
                catalog[(platform, work.ExternalId)] = work;
            }
            else work.PublishedAt ??= fileWork.PublishedAt;
            WorkTags.Set(work, fileWork.Tags);

            if (userWorks.TryGetValue(work.Id, out var userWork))
            {
                if (preferNewer && fileWork.UpdatedAt > userWork.UpdatedAt && fileWork.Status is not null)
                {
                    userWork.Status = fileWork.Status.Value;
                    userWork.UpdatedAt = fileWork.UpdatedAt.Value;
                    workCounts.Updated++;
                }
                else workCounts.Unchanged++;
                continue;
            }
            db.UserWorks.Add(new UserWork
            {
                UserId = userId,
                Work = work,
                Status = fileWork.Status ?? WorkStatus.Queued,
                AddedAt = fileWork.AddedAt ?? now,
                UpdatedAt = fileWork.UpdatedAt ?? fileWork.AddedAt ?? now,
            });
            workCounts.Added++;
        }

        await AddCategoriesAsync(db, userId, works, catalog, ct);

        // A dry run saves too, inside the transaction, and then rolls back (the transaction is disposed without a
        // commit): the preview goes through the same database checks as the real import.
        await db.SaveChangesAsync(ct);
        if (!dryRun)
        {
            await transaction.CommitAsync(ct);
            tagSignal.Set();
        }
        return Results.Ok(new Response(dryRun, workCounts.ToCounts(), artistCounts.ToCounts()));
    }

    // The file's own changes to categories (added, taken off), for works that have no change of mine for them yet.
    private static async Task AddCategoriesAsync(AppDoomscrollDbContext db, Guid userId, List<FileWork> works,
        Dictionary<(Platform, string), Work> catalog, CancellationToken ct)
    {
        var wanted = works
            .SelectMany(w => (w.Categories ?? []).Select(c => (catalog[(w.Platform!.Value, w.ExternalId!)].Id, c?.Key,
                Name: ChangeWorkCategories.CleanName(c?.Name), Removed: c?.Removed ?? false)))
            .Where(x => x.Name is { Length: <= Category.MaxNameLength })
            .ToList();
        if (wanted.Count == 0) return;

        var categories = new Dictionary<(string?, string, bool), Guid?>();
        foreach (var (key, name, removed) in wanted.Select(x => (x.Key, x.Name!, x.Removed)).Distinct())
        {
            var shared = key is null ? null : await db.Categories.Where(c => c.Key == key).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
            if (shared is not null || removed)
            {
                categories[(key, name, removed)] = shared;
                continue;
            }
            // A shared one this catalog does not know yet becomes one of mine with the same name.
            var own = name.Length > ChangeWorkCategories.MaxNameLength ? name[..ChangeWorkCategories.MaxNameLength].TrimEnd() : name;
            categories[(key, name, removed)] = (await ChangeWorkCategories.FindOrCreateAsync(db, userId, own, ct)).Id;
        }
        var changed = (await db.UserWorkCategories.Where(c => c.UserId == userId).Select(c => new { c.WorkId, c.CategoryId }).ToListAsync(ct))
            .Select(c => (c.WorkId, c.CategoryId)).ToHashSet();
        foreach (var (workId, key, name, removed) in wanted)
        {
            if (categories[(key, name!, removed)] is { } categoryId && changed.Add((workId, categoryId)))
                db.UserWorkCategories.Add(new UserWorkCategory { UserId = userId, WorkId = workId, CategoryId = categoryId, Removed = removed });
        }
    }

    private static List<FileProfile?> ValidProfiles(List<FileProfile?>? profiles) =>
        (profiles ?? [])
            .Where(p => p is { Platform: not null }
                && !string.IsNullOrWhiteSpace(p.ExternalId) && !string.IsNullOrWhiteSpace(p.ProfileUrl))
            .DistinctBy(p => (p!.Platform, p.ExternalId))
            .ToList();

    private static string Name(string? displayName, FileProfile profile) =>
        PlainText.From(displayName) ?? PlainText.From(profile.DisplayName) ?? PlainText.From(profile.Handle) ?? profile.ExternalId!;

    private static ArtistProfile NewProfile(Platform platform, string externalId, string profileUrl, string? handle,
        string? displayName, string? avatarUrl) => new()
    {
        Platform = platform,
        ExternalId = externalId,
        ProfileUrl = profileUrl,
        Handle = PlainText.From(handle),
        DisplayName = PlainText.From(displayName),
        AvatarUrl = avatarUrl,
    };

    private sealed class Tally
    {
        public int Added, Updated, Unchanged, Skipped;
        public Counts ToCounts() => new(Added, Updated, Unchanged, Skipped);
    }
}
