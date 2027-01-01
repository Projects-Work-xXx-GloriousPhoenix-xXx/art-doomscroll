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
    // Perceptual hashes of the thumbnail (docs/duplicates.md, step 3), by ImageHashWorker: pHash (DCT) and dHash
    // (gradient), 64 bits each. HashedAt null: not hashed yet; set with null hashes: the thumbnail could not be read or is blank.
    public long? PHash { get; set; }
    public long? DHash { get; set; }
    public DateTime? HashedAt { get; set; }
    // Is the picture still there (docs/unavailable.md), by PictureCheckWorker: when to ask next (null: now), since when
    // the host says "not found", and whether it said so again some days later.
    public DateTime? PictureCheckAt { get; set; }
    public DateTime? PictureMissingSince { get; set; }
    public bool PictureUnavailable { get; set; }
    // The site's tags, normalized (docs/categories.md): null until the extension sent them or TagWorker read them.
    // TagsCheckAt: when to read next (null: now). CategorizedAt null: the tags are still to be turned into categories.
    public string[]? Tags { get; set; }
    public DateTime? TagsCheckAt { get; set; }
    public DateTime? CategorizedAt { get; set; }
}
