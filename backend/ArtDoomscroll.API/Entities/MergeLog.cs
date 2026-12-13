namespace ArtDoomscroll.API.Entities;

// One change of groups in a library (docs/duplicates.md), kept so it can be undone: a merge (entries joined) or a
// split (one taken out), with the group each touched entry was in before. UserId is the user whose library changed
// (catalog merges come later).
public class MergeLog : BaseEntity
{
    public Guid UserId { get; init; }
    public required string Kind { get; init; }
    // The main entry's id (WorkId or ArtistId): the merged group; for a split, the entry taken out.
    public Guid GroupId { get; init; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    public DateTime? UndoneAt { get; set; }
    // Made by a catalog merge (CatalogMerge), not by me: undone with it.
    public Guid? CatalogMergeId { get; set; }
    public List<MergeLogItem> Items { get; init; } = [];
}

// An entry the change touched: its id (WorkId or ArtistId) and its GroupId before.
public class MergeLogItem
{
    public Guid ItemId { get; init; }
    public Guid? PreviousGroupId { get; init; }
}

public static class MergeKind
{
    public const string Work = "Work";
    public const string Artist = "Artist";
    public const string WorkSplit = "WorkSplit";
    public const string ArtistSplit = "ArtistSplit";

    public static bool IsWork(string kind) => kind is Work or WorkSplit;
}
