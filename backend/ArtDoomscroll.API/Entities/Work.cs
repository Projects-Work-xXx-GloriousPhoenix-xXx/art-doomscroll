using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Entities;

public class Work : BaseEntity
{
    public Guid ArtistProfileId { get; init; }
    public ArtistProfile ArtistProfile { get; init; } = null!;

    public required Platform Platform { get; init; }
    public required string ExternalId { get; init; }
    public required string Url { get; set; }
    public string? Title { get; set; }
    public string? ThumbnailUrl { get; set; }
    public MediaType MediaType { get; set; } = MediaType.Image;
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    // When the platform published it (sent by the extension; null for works saved before it was). The earliest
    // published source of a merged group is its main one.
    public DateTime? PublishedAt { get; set; }
    // The catalog group (docs/duplicates.md, step 2): the WorkId of its main work, null for a group of its own. Set by
    // catalog merges, for everyone; my library's own groups are UserWork.GroupId.
    public Guid? CatalogGroupId { get; set; }
}
