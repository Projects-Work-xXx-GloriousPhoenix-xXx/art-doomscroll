namespace ArtDoomscroll.API.Entities;

// One merge of library entries (docs/duplicates.md), kept so it can be undone: which entries were joined and the
// group each was in before. UserId is the user whose library was merged (catalog merges come later).
public class MergeLog : BaseEntity
{
    public Guid UserId { get; init; }
    public required string Kind { get; init; }
    // The main entry's id (WorkId or ArtistId): the merged group.
    public Guid GroupId { get; init; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    public DateTime? UndoneAt { get; set; }
    public List<MergeLogItem> Items { get; init; } = [];
}

// An entry of the merge: its id (WorkId or ArtistId) and its GroupId before the merge.
public class MergeLogItem
{
    public Guid ItemId { get; init; }
    public Guid? PreviousGroupId { get; init; }
}

public static class MergeKind
{
    public const string Work = "Work";
    public const string Artist = "Artist";
}
