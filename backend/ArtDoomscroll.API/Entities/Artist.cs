namespace ArtDoomscroll.API.Entities;

public class Artist : BaseEntity
{
    public required string DisplayName { get; set; }
    public DateTime CreatedAt { get; init; } = DateTime.UtcNow;
    // As Work.CatalogGroupId: the ArtistId of the catalog group's main artist; null for a group of its own.
    public Guid? CatalogGroupId { get; set; }

    public List<ArtistProfile> Profiles { get; init; } = [];
}
