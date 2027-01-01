using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Categories;

// A work's tags and the categories they give it.
public static class WorkTags
{
    // Tags sent with a saved work (the extension reads them on the page). Null: not sent. New ones are sorted again.
    public static void Set(Work work, string?[]? tags)
    {
        if (tags is null) return;
        var names = TagNames.Normalize(tags);
        if (work.Tags is not null && (names.Length == 0 || work.Tags.ToHashSet().SetEquals(names))) return;
        work.Tags = names;
        work.CategorizedAt = null;
    }

    // At once when every tag is known already; otherwise the worker asks about the new ones.
    public static async Task ApplyIfKnownAsync(AppDoomscrollDbContext db, Work work, TagSignal signal, CancellationToken ct)
    {
        if (work.CategorizedAt is not null) return;
        if (work.Tags is { } tags && await db.TagNames.CountAsync(t => tags.Contains(t.Name), ct) == tags.Length)
            await ApplyAsync(db, work.Id, tags, ct);
        else signal.Set();
    }

    // The work's categories become what its tags mean now. Not if it got other tags meanwhile.
    internal static async Task ApplyAsync(AppDoomscrollDbContext db, Guid workId, string[] tags, CancellationToken ct) =>
        await db.Database.ExecuteSqlAsync($"""
            WITH work AS (
                UPDATE "Works" SET "CategorizedAt" = now() WHERE "Id" = {workId} AND "Tags" = {tags} RETURNING "Id"
            ), found AS (
                SELECT DISTINCT "CategoryId" FROM "TagNames" WHERE "Name" = ANY({tags}) AND "CategoryId" IS NOT NULL
            ), gone AS (
                DELETE FROM "WorkCategories" WHERE "WorkId" IN (SELECT "Id" FROM work)
                    AND "CategoryId" NOT IN (SELECT "CategoryId" FROM found)
            )
            INSERT INTO "WorkCategories" ("WorkId", "CategoryId")
            SELECT work."Id", found."CategoryId" FROM work, found
            ON CONFLICT DO NOTHING
            """, ct);
}
