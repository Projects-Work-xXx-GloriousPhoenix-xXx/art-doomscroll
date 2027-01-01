using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Entities;

// A category of works (docs/categories.md). Character and Series: shared, one per Danbooru tag (Key). Own: a user's,
// without a Key.
public class Category : BaseEntity
{
    public const int MaxNameLength = 200;

    public required CategoryKind Kind { get; init; }
    public required string Name { get; set; }
    public string? Key { get; init; }
    public Guid? UserId { get; init; }
}

// What a site's tag means: a category, or nothing (a general tag, an unknown or an ambiguous one). Name: normalized
// (TagNames.Normalize). Asked once per tag.
public class TagName
{
    public required string Name { get; init; }
    public Guid? CategoryId { get; set; }
    public DateTime CheckedAt { get; set; } = DateTime.UtcNow;
}

// A category a work has by its tags, for everyone who saved it.
public class WorkCategory
{
    public Guid WorkId { get; init; }
    public Guid CategoryId { get; init; }
}

// My own change to a work's categories: added by hand, or Removed (the tags gave it, I took it off).
public class UserWorkCategory
{
    public Guid UserId { get; init; }
    public Guid WorkId { get; init; }
    public Guid CategoryId { get; init; }
    public bool Removed { get; set; }
}
