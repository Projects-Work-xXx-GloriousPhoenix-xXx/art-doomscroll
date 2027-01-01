using ArtDoomscroll.API.Auth;
using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Features.Catalog;
using ArtDoomscroll.API.Features.Categories;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Features.Merges;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Works;

public static class AddWork
{
    public record Request(Platform? Platform, string? ExternalId, string? Url, string? Title, string? ThumbnailUrl, WorkStatus? Status, ArtistData Artist,
        MediaType? MediaType = null, DateTime? PublishedAt = null, string?[]? Tags = null);
    public record ArtistData(string? ExternalId, string? ProfileUrl, string? Handle, string? DisplayName, string? AvatarUrl);
    public record Response(Guid WorkId, Guid ArtistId, WorkStatus Status, bool IsNew, ArtistStatus? ArtistStatus);
    public static void Map(IEndpointRouteBuilder app) => app.MapPost("/works", Handle);
    private static async Task<IResult> Handle(Request req, AppDoomscrollDbContext db, ICurrentUser currentUser, TagSignal tagSignal, CancellationToken ct)
    {
        var validationErrors = new Dictionary<string, string[]>();
        if (req.Platform is null)
        {
            validationErrors.Add("platform", ["Required field"]);
        }
        if (string.IsNullOrWhiteSpace(req.ExternalId))
        {
            validationErrors.Add("externalId", ["Required field"]);
        }
        if (string.IsNullOrWhiteSpace(req.Url))
        {
            validationErrors.Add("url", ["Required field"]);
        }
        if (req.Artist is null)
        {
            validationErrors.Add("artist", ["Required field"]);
        }
        else
        {
            if (string.IsNullOrWhiteSpace(req.Artist.ExternalId))
            {
                validationErrors.Add("artist.externalId", ["Required field"]);
            }
            if (string.IsNullOrWhiteSpace(req.Artist.ProfileUrl))
            {
                validationErrors.Add("artist.profileUrl", ["Required field"]);
            }
        }
        if (validationErrors.Count != 0)
        {
            return Results.ValidationProblem(validationErrors);
        }

        var artist = req.Artist!;
        var platform = req.Platform!.Value;
        var (profile, profileIsNew) = await ArtistProfileResolver.FindOrCreateAsync(db, platform, artist.ExternalId!, artist.ProfileUrl!, artist.Handle, artist.DisplayName, artist.AvatarUrl, ct);
        
        var work = await db.Works.FirstOrDefaultAsync(w => w.Platform == platform && w.ExternalId == req.ExternalId, ct);
        if (work is null)
        {
            work = new Work
            {
                Platform = platform,
                ExternalId = req.ExternalId!,
                Url = req.Url!,
                Title = PlainText.From(req.Title),
                ThumbnailUrl = req.ThumbnailUrl,
                MediaType = req.MediaType ?? MediaType.Image,
                PublishedAt = req.PublishedAt?.ToUniversalTime(),
                ArtistProfile = profile
            };

            db.Works.Add(work);
        }
        else
        {
            work.Title = PlainText.From(req.Title) ?? work.Title;
            // Another thumbnail: hashed again (ImageHashWorker).
            if (req.ThumbnailUrl is not null && req.ThumbnailUrl != work.ThumbnailUrl
                && (work.PictureMissingSince is not null || !PixivPages.IsLaterPageOf(work.ThumbnailUrl, req.ThumbnailUrl)))
            {
                work.HashedAt = null;
                work.ThumbnailUrl = req.ThumbnailUrl;
                // The old picture may be gone; this one was just on the page (docs/unavailable.md).
                work.PictureMissingSince = null;
                work.PictureUnavailable = false;
            }
            // Gone by our last check, but saved from its page now: look again.
            if (work.PictureMissingSince is not null) work.PictureCheckAt = null;
            work.MediaType = req.MediaType ?? work.MediaType;
            work.PublishedAt ??= req.PublishedAt?.ToUniversalTime();
            work.Url = req.Url!;
        }

        WorkTags.Set(work, req.Tags);

        var userWork = await db.UserWorks.FirstOrDefaultAsync(uw => uw.UserId == currentUser.UserId && uw.WorkId == work.Id, ct);
        var isNew = userWork is null;
        if (isNew)
        {
            userWork = new UserWork
            {
                UserId = currentUser.UserId,
                Work = work,
                Status = req.Status ?? WorkStatus.Queued
            };

            db.UserWorks.Add(userWork);
        }
        else if (req.Status is not null)
        {
            userWork!.Status = req.Status.Value;
            userWork.UpdatedAt = DateTime.UtcNow;
        }

        await db.SaveChangesAsync(ct);
        await WorkTags.ApplyIfKnownAsync(db, work, tagSignal, ct);

        // A status for a saved work is the group's: the other sources of a merged work get it too.
        if (!isNew && req.Status is not null)
        {
            var key = userWork!.GroupId ?? userWork.WorkId;
            var status = req.Status!.Value;
            var now = DateTime.UtcNow;
            await db.UserWorks
                .Where(uw => uw.UserId == currentUser.UserId && (uw.GroupId ?? uw.WorkId) == key)
                .ExecuteUpdateAsync(u => u.SetProperty(uw => uw.Status, status).SetProperty(uw => uw.UpdatedAt, now), ct);
        }

        // Another copy of this work is in my library already (merged for everyone in the catalog): the new one joins it,
        // with the status just given, or the copy's when none was (docs/duplicates.md, step 2).
        if (isNew)
        {
            var key = work.CatalogGroupId ?? work.Id;
            var copy = await db.UserWorks
                .Where(uw => uw.UserId == currentUser.UserId && uw.WorkId != work.Id && (uw.Work.CatalogGroupId ?? uw.WorkId) == key)
                .Select(uw => new { uw.WorkId, uw.Status })
                .FirstOrDefaultAsync(ct);
            // Not if I said "not the same" about this work (a split of what the catalog merged).
            var refused = copy is not null && await db.DuplicateVotes.AnyAsync(v => v.UserId == currentUser.UserId && !v.Yes
                && v.Pair.Kind == MergeKind.Work && (v.Pair.AId == work.Id || v.Pair.BId == work.Id), ct);
            if (copy is not null && !refused)
            {
                // Tied to the catalog merge that made the group, so undoing that merge undoes this join too.
                var catalogMergeId = await db.CatalogMerges
                    .Where(m => m.Kind == MergeKind.Work && m.GroupId == key && m.UndoneAt == null)
                    .OrderByDescending(m => m.CreatedAt).Select(m => (Guid?)m.Id).FirstOrDefaultAsync(ct);
                await MergeWorks.MergeAsync(db, currentUser.UserId, [work.Id, copy.WorkId], null, ct, catalogMergeId);
                var status = req.Status ?? copy.Status;
                var joined = await db.UserWorks.Where(uw => uw.UserId == currentUser.UserId && uw.WorkId == work.Id)
                    .Select(uw => uw.GroupId ?? uw.WorkId).FirstAsync(ct);
                var now = DateTime.UtcNow;
                await db.UserWorks
                    .Where(uw => uw.UserId == currentUser.UserId && (uw.GroupId ?? uw.WorkId) == joined && uw.Status != status)
                    .ExecuteUpdateAsync(u => u.SetProperty(uw => uw.Status, status).SetProperty(uw => uw.UpdatedAt, now), ct);
                userWork!.Status = status;
            }
        }

        var artistStatus = profileIsNew
            ? null
            : await db.UserArtists
                .Where(ua => ua.UserId == currentUser.UserId && ua.ArtistId == profile.ArtistId)
                .Select(ua => (ArtistStatus?)ua.Status)
                .FirstOrDefaultAsync(ct);


        var response = new Response(work.Id, profile.ArtistId, userWork!.Status, isNew, artistStatus);
        return isNew
            ? Results.Created($"/works/{work.Id}", response)
            : Results.Ok(response);
    }
}