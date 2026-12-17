using Microsoft.EntityFrameworkCore;

namespace SocialService.Data;

public sealed class SocialDbContext(DbContextOptions<SocialDbContext> options) : DbContext(options)
{
    public DbSet<SocialServiceState> ServiceStateRecords => Set<SocialServiceState>();
    public DbSet<PostEntity> Posts => Set<PostEntity>();
    public DbSet<PostLikeEntity> PostLikes => Set<PostLikeEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<SocialServiceState>(entity =>
        {
            entity.ToTable("service_state_records", "social");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.ServiceName).HasMaxLength(100).IsRequired();
            entity.Property(x => x.SchemaVersion).HasMaxLength(32).IsRequired();
            entity.Property(x => x.InitializedAtUtc).IsRequired();
            entity.Property(x => x.LastVerifiedAtUtc).IsRequired();
        });

        modelBuilder.Entity<PostEntity>(entity =>
        {
            entity.ToTable("posts", "social");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.AuthorId).IsRequired();
            entity.Property(x => x.AuthorUsername).HasMaxLength(64).IsRequired();
            entity.Property(x => x.AuthorDisplayName).HasMaxLength(120).IsRequired();
            entity.Property(x => x.Content).HasMaxLength(2000).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAtUtc).IsRequired();
            entity.HasIndex(x => x.CreatedAtUtc);
            entity.HasIndex(x => x.AuthorId);
        });

        modelBuilder.Entity<PostLikeEntity>(entity =>
        {
            entity.ToTable("post_likes", "social");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.PostId).IsRequired();
            entity.Property(x => x.UserId).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.HasIndex(x => new { x.PostId, x.UserId }).IsUnique();
            entity.HasIndex(x => x.PostId);
            entity.HasOne<PostEntity>()
                .WithMany()
                .HasForeignKey(x => x.PostId)
                .OnDelete(DeleteBehavior.Cascade);
        });
    }
}

public sealed class SocialServiceState
{
    public Guid Id { get; set; }
    public string ServiceName { get; set; } = string.Empty;
    public string SchemaVersion { get; set; } = string.Empty;
    public DateTimeOffset InitializedAtUtc { get; set; }
    public DateTimeOffset LastVerifiedAtUtc { get; set; }
}

public sealed class PostEntity
{
    public Guid Id { get; set; }
    public Guid AuthorId { get; set; }
    public string AuthorUsername { get; set; } = string.Empty;
    public string AuthorDisplayName { get; set; } = string.Empty;
    public string Content { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
}

public sealed class PostLikeEntity
{
    public Guid Id { get; set; }
    public Guid PostId { get; set; }
    public Guid UserId { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
}
