using ArtDoomscroll.API.Data;
using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Features.Categories;

// The categories of my works (docs/categories.md). A merged work is one: it has what any of its copies has by tags or
// by hand, without what I took off any of them.
public static class LibraryCategories
{
    public record CategoryDto(Guid Id, string Name, CategoryKind Kind);

    // A merged work (its key, GroupId ?? WorkId) and one of its categories.
    public class Entry
    {
        public Guid Key { get; init; }
        public Guid CategoryId { get; init; }
    }

    internal static IQueryable<Entry> Entries(AppDoomscrollDbContext db, Guid userId)
    {
        var mine = db.UserWorks.Where(uw => uw.UserId == userId);
        var byTags = mine.Join(db.WorkCategories, uw => uw.WorkId, c => c.WorkId,
            (uw, c) => new Entry { Key = uw.GroupId ?? uw.WorkId, CategoryId = c.CategoryId });
        var changes = db.UserWorkCategories.Where(c => c.UserId == userId);
        var added = mine.Join(changes.Where(c => !c.Removed), uw => uw.WorkId, c => c.WorkId,
            (uw, c) => new Entry { Key = uw.GroupId ?? uw.WorkId, CategoryId = c.CategoryId });
        var removed = mine.Join(changes.Where(c => c.Removed), uw => uw.WorkId, c => c.WorkId,
            (uw, c) => new Entry { Key = uw.GroupId ?? uw.WorkId, CategoryId = c.CategoryId });
        return byTags.Union(added).Where(e => !removed.Any(r => r.Key == e.Key && r.CategoryId == e.CategoryId));
    }

    // My own categories first, then characters, then series; by name. The first one is where a work stands when works
    // are grouped by category.
    internal static IOrderedQueryable<Category> Ordered(IQueryable<Category> categories) => categories
        .OrderBy(c => c.Kind == CategoryKind.Own ? 0 : c.Kind == CategoryKind.Character ? 1 : 2)
        .ThenBy(c => c.Name.ToLower())
        .ThenBy(c => c.Id);

    // Of these merged works, by key.
    internal static async Task<ILookup<Guid, CategoryDto>> OfAsync(AppDoomscrollDbContext db, Guid userId,
        IReadOnlyCollection<Guid> keys, CancellationToken ct)
    {
        if (keys.Count == 0) return Array.Empty<(Guid, CategoryDto)>().ToLookup(x => x.Item1, x => x.Item2);
        var entries = await Entries(db, userId).Where(e => keys.Contains(e.Key)).ToListAsync(ct);
        var ids = entries.Select(e => e.CategoryId).Distinct().ToList();
        var order = await Ordered(db.Categories.AsNoTracking().Where(c => ids.Contains(c.Id)))
            .Select(c => new CategoryDto(c.Id, c.Name, c.Kind))
            .ToListAsync(ct);
        var byCategory = entries.ToLookup(e => e.CategoryId, e => e.Key);
        return order.SelectMany(c => byCategory[c.Id].Select(key => (Key: key, Category: c))).ToLookup(x => x.Key, x => x.Category);
    }
}
