namespace ArtDoomscroll.API.Entities;

// Two catalog works whose thumbnails look the same (docs/duplicates.md, step 3): found by ImageHashWorker, A < B.
// Distances are Hamming distances of the 64-bit hashes (0: identical). Libraries holding both get them as possible
// duplicates; nothing is merged without a click.
public class ImageMatch : BaseEntity
{
    public Guid AId { get; init; }
    public Guid BId { get; init; }
    public int PDistance { get; init; }
    public int DDistance { get; init; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
}
