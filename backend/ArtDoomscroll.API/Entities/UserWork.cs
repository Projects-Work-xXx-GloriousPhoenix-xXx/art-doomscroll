using ArtDoomscroll.API.Enums;

namespace ArtDoomscroll.API.Entities;

public class UserWork
{
    public Guid UserId { get; init; }
    public User User { get; init; } = null!;
    public Guid WorkId { get; init; }
    public Work Work { get; init; } = null!;

    public WorkStatus Status { get; set; } = WorkStatus.Queued;
    public DateTime AddedAt { get; init; } = DateTime.UtcNow;
    public DateTime UpdatedAt { get; set; } = DateTime.UtcNow;
    // The group in my library this entry belongs to (docs/duplicates.md): the WorkId of the group's main entry.
    // Null: a group of its own (the main is the entry itself). Use LibraryGroups.WorkKey for the effective group.
    public Guid? GroupId { get; set; }
    // Keep on the Unavailable page (docs/unavailable.md): not asked again unless the picture comes back and goes later.
    public DateTime? UnavailableKeptAt { get; set; }
}
