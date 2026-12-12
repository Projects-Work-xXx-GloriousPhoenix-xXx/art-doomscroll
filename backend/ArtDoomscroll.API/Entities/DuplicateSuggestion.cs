namespace ArtDoomscroll.API.Entities;

// A pair of my library the server thinks may be the same work (or artist), found by text (docs/duplicates.md,
// Possible duplicates): two entries of different groups. Pending until answered: Same merges them, NotSame is
// remembered so the pair is never suggested again. A and B are WorkIds (ArtistIds), A < B.
public class DuplicateSuggestion : BaseEntity
{
    public Guid UserId { get; init; }
    public required string Kind { get; init; }
    public Guid AId { get; init; }
    public Guid BId { get; init; }
    // 0..1: how alike the titles (names) are, plus a little for posts made close together.
    public double Score { get; set; }
    // Why it is suggested, for the page: "Same artist · similar title · posted the same day".
    public required string Reason { get; set; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    // Null while pending; DuplicateDecision.Same or NotSame.
    public string? Decision { get; set; }
    public DateTime? DecidedAt { get; set; }
}

public static class DuplicateDecision
{
    public const string Same = "Same";
    public const string NotSame = "NotSame";
}
