using ArtDoomscroll.API.Entities;
using ArtDoomscroll.API.Enums;
using ArtDoomscroll.API.Shared;
using Microsoft.EntityFrameworkCore;

namespace ArtDoomscroll.API.Data;

public class AppDoomscrollDbContext(DbContextOptions<AppDoomscrollDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Artist> Artists => Set<Artist>();
    public DbSet<ArtistProfile> ArtistProfiles => Set<ArtistProfile>();
    public DbSet<Work> Works => Set<Work>();
    public DbSet<UserArtist> UserArtists => Set<UserArtist>();
    public DbSet<UserWork> UserWorks => Set<UserWork>();
    public DbSet<UserLogin> UserLogins => Set<UserLogin>();
    public DbSet<RefreshToken> RefreshTokens => Set<RefreshToken>();
    public DbSet<MergeLog> MergeLogs => Set<MergeLog>();
    public DbSet<DuplicateSuggestion> DuplicateSuggestions => Set<DuplicateSuggestion>();
    public DbSet<DuplicatePair> DuplicatePairs => Set<DuplicatePair>();
    public DbSet<DuplicateVote> DuplicateVotes => Set<DuplicateVote>();
    public DbSet<CatalogMerge> CatalogMerges => Set<CatalogMerge>();
    public DbSet<ImageMatch> ImageMatches => Set<ImageMatch>();

    protected override void OnModelCreating(ModelBuilder b)
    {
        b.HasPostgresExtension("extensions", "pg_trgm");
        b.HasDbFunction(typeof(Trigram).GetMethod(nameof(Trigram.WordSimilarity))!)
            .HasName("word_similarity")
            .HasSchema("extensions");

        b.Entity<ArtistProfile>().HasIndex(p => new { p.Platform, p.ExternalId }).IsUnique();
        b.Entity<Work>().HasIndex(w => new { w.Platform, w.ExternalId }).IsUnique();

        b.Entity<UserArtist>().HasKey(x => new { x.UserId, x.ArtistId });
        b.Entity<UserWork>().HasKey(x => new { x.UserId, x.WorkId });
        b.Entity<UserWork>().HasIndex(x => new { x.UserId, x.GroupId });
        b.Entity<UserArtist>().HasIndex(x => new { x.UserId, x.GroupId });
        b.Entity<MergeLog>(m =>
        {
            m.HasIndex(x => new { x.UserId, x.CreatedAt });
            m.Property(x => x.Kind).HasMaxLength(16);
            m.ComplexCollection(x => x.Items, i => i.ToJson());
            // Deleting an account deletes its merge log too.
            m.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });

        b.Entity<DuplicateSuggestion>(d =>
        {
            d.HasIndex(x => new { x.UserId, x.Kind, x.AId, x.BId }).IsUnique();
            d.Property(x => x.Kind).HasMaxLength(16);
            d.Property(x => x.Decision).HasMaxLength(16);
            d.Property(x => x.Reason).HasMaxLength(128);
            d.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<User>().Property(x => x.DuplicatesScanKey).HasMaxLength(128);
        b.Entity<User>().Property(x => x.ExtensionSettings).HasColumnType("jsonb");
        b.Entity<User>().Property(x => x.SiteSettings).HasColumnType("jsonb");
        b.Entity<DuplicatePair>(p =>
        {
            p.HasIndex(x => new { x.Kind, x.AId, x.BId }).IsUnique();
            p.HasIndex(x => new { x.State, x.Reported });
            p.Property(x => x.Kind).HasMaxLength(16);
            p.Property(x => x.State).HasMaxLength(16);
            p.HasOne<User>().WithMany().HasForeignKey(x => x.DecidedById).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<DuplicateVote>(v =>
        {
            v.HasKey(x => new { x.PairId, x.UserId });
            v.HasIndex(x => x.UserId);
            v.HasOne(x => x.Pair).WithMany(x => x.Votes).HasForeignKey(x => x.PairId).OnDelete(DeleteBehavior.Cascade);
            v.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<CatalogMerge>(m =>
        {
            m.Property(x => x.Kind).HasMaxLength(16);
            m.ComplexCollection(x => x.Items, i => i.ToJson());
            m.HasOne<User>().WithMany().HasForeignKey(x => x.ById).OnDelete(DeleteBehavior.SetNull);
        });
        b.Entity<MergeLog>().HasIndex(x => x.CatalogMergeId);
        b.Entity<Work>().HasIndex(x => x.CatalogGroupId);
        // The hash worker's queue: works not hashed yet.
        b.Entity<Work>().HasIndex(x => x.CreatedAt).HasFilter("\"HashedAt\" IS NULL").HasDatabaseName("IX_Works_NotHashed");
        // The picture check's queue, and the few works found gone.
        b.Entity<Work>().HasIndex(x => x.PictureCheckAt);
        b.Entity<Work>().HasIndex(x => x.Id).HasFilter("\"PictureUnavailable\"").HasDatabaseName("IX_Works_Unavailable");
        // Rows written by code that does not know the column (the deployed version while the migration is applied).
        b.Entity<Work>().Property(x => x.PictureUnavailable).HasDefaultValue(false);
        b.Entity<ImageMatch>(m =>
        {
            m.HasIndex(x => new { x.AId, x.BId }).IsUnique();
            m.HasIndex(x => x.BId);
            m.HasOne<Work>().WithMany().HasForeignKey(x => x.AId).OnDelete(DeleteBehavior.Cascade);
            m.HasOne<Work>().WithMany().HasForeignKey(x => x.BId).OnDelete(DeleteBehavior.Cascade);
        });
        b.Entity<Artist>().HasIndex(x => x.CatalogGroupId);
        // Rows written by code that does not know the column (the deployed version while the migration is applied).
        b.Entity<User>().Property(x => x.Role).HasDefaultValueSql("'User'").HasSentinel(Role.User);
        // One admin (docs/duplicates.md, Roles).
        b.Entity<User>().HasIndex(x => x.Role).IsUnique().HasFilter("\"Role\" = 'Admin'").HasDatabaseName("IX_Users_OneAdmin");

        b.Entity<UserLogin>().HasIndex(x => new { x.Provider, x.ProviderKey }).IsUnique();
        b.Entity<RefreshToken>(t =>
        {
            t.HasIndex(x => x.TokenHash).IsUnique();
            t.HasIndex(x => new { x.UserId, x.SessionId });
            // Defaults for rows written by code that does not know these columns (the deployed version while the
            // migration is already applied): every such token is a session of its own.
            t.Property(x => x.SessionId).HasDefaultValueSql("gen_random_uuid()");
            t.Property(x => x.SessionStartedAt).HasDefaultValueSql("now()");
            t.Property(x => x.Client).HasMaxLength(16);
            t.Property(x => x.UserAgent).HasMaxLength(512);
            t.Property(x => x.RevokedReason).HasMaxLength(32);
        });
    }

    protected override void ConfigureConventions(ModelConfigurationBuilder configurationBuilder)
    {
        configurationBuilder.Properties<Platform>().HaveConversion<string>().HaveMaxLength(32);
        configurationBuilder.Properties<ArtistStatus>().HaveConversion<string>().HaveMaxLength(32);
        configurationBuilder.Properties<WorkStatus>().HaveConversion<string>().HaveMaxLength(32);
        configurationBuilder.Properties<Role>().HaveConversion<string>().HaveMaxLength(16);
        configurationBuilder.Properties<MediaType>().HaveConversion<string>().HaveMaxLength(32);
    }
}
