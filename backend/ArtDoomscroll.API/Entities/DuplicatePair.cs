namespace ArtDoomscroll.API.Entities;

// A pair of catalog works (or artists) someone said are the same, or not (docs/duplicates.md, Votes). One row per
// pair, A < B; the votes are DuplicateVotes, counted when needed (never stored, so a deleted account's votes go
// with it). State: Open while votes come in, Disputed for the review queue, Merged or Rejected once decided by the
// votes (DecidedById null) or a moderator (final: votes no longer change it).
public class DuplicatePair : BaseEntity
{
    public required string Kind { get; init; }
    public Guid AId { get; init; }
    public Guid BId { get; init; }
    public string State { get; set; } = PairState.Open;
    // Someone merged it by hand (Report duplicate): it goes to the review queue unless the votes merge it first.
    public bool Reported { get; set; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    public DateTime? DecidedAt { get; set; }
    public Guid? DecidedById { get; set; }
    // The catalog merge it made (Merged), to undo it.
    public Guid? CatalogMergeId { get; set; }
    public List<DuplicateVote> Votes { get; init; } = [];
}

public class DuplicateVote
{
    public Guid PairId { get; init; }
    public DuplicatePair Pair { get; init; } = null!;
    public Guid UserId { get; init; }
    public bool Yes { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}

public static class PairState
{
    public const string Open = "Open";
    public const string Disputed = "Disputed";
    public const string Merged = "Merged";
    public const string Rejected = "Rejected";
}

// A merge in the shared catalog: works (artists) joined into one catalog group, and every library holding more than
// one of them merged too (MergeLogs with this CatalogMergeId). Undone by a moderator: both are put back.
public class CatalogMerge : BaseEntity
{
    public required string Kind { get; init; }
    public Guid PairId { get; init; }
    public Guid GroupId { get; init; }
    // Null: merged by the votes.
    public Guid? ById { get; init; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    public DateTime? UndoneAt { get; set; }
    // Each work (artist) of the joined groups and its CatalogGroupId before.
    public List<MergeLogItem> Items { get; init; } = [];
}
