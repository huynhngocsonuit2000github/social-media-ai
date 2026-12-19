using Microsoft.EntityFrameworkCore;

namespace IdentityService.Data;

public sealed class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<IdentityServiceState> ServiceStateRecords => Set<IdentityServiceState>();
    public DbSet<UserAccount> Users => Set<UserAccount>();
    public DbSet<FriendshipEntity> Friendships => Set<FriendshipEntity>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<IdentityServiceState>(entity =>
        {
            entity.ToTable("service_state_records", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.ServiceName).HasMaxLength(100).IsRequired();
            entity.Property(x => x.SchemaVersion).HasMaxLength(32).IsRequired();
            entity.Property(x => x.InitializedAtUtc).IsRequired();
            entity.Property(x => x.LastVerifiedAtUtc).IsRequired();
        });

        modelBuilder.Entity<UserAccount>(entity =>
        {
            entity.ToTable("users", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.Username).HasMaxLength(64).IsRequired();
            entity.Property(x => x.NormalizedUsername).HasMaxLength(64).IsRequired();
            entity.Property(x => x.Email).HasMaxLength(256).IsRequired();
            entity.Property(x => x.NormalizedEmail).HasMaxLength(256).IsRequired();
            entity.Property(x => x.PasswordHash).HasMaxLength(512).IsRequired();
            entity.Property(x => x.DisplayName).HasMaxLength(100).IsRequired();
            entity.Property(x => x.AvatarUrl).HasMaxLength(500);
            entity.Property(x => x.CoverUrl).HasMaxLength(500);
            entity.Property(x => x.Bio).HasMaxLength(500);
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAtUtc).IsRequired();

            entity.HasIndex(x => x.NormalizedUsername).IsUnique();
            entity.HasIndex(x => x.NormalizedEmail).IsUnique();
            entity.HasIndex(x => x.DisplayName);
        });

        modelBuilder.Entity<FriendshipEntity>(entity =>
        {
            entity.ToTable("friendships", "identity");
            entity.HasKey(x => x.Id);
            entity.Property(x => x.LowUserId).IsRequired();
            entity.Property(x => x.HighUserId).IsRequired();
            entity.Property(x => x.RequesterId).IsRequired();
            entity.Property(x => x.RecipientId).IsRequired();
            entity.Property(x => x.Status).HasMaxLength(32).IsRequired();
            entity.Property(x => x.CreatedAtUtc).IsRequired();
            entity.Property(x => x.UpdatedAtUtc).IsRequired();

            entity.HasIndex(x => new { x.LowUserId, x.HighUserId }).IsUnique();
            entity.HasIndex(x => x.RequesterId);
            entity.HasIndex(x => x.RecipientId);
            entity.HasIndex(x => x.Status);
        });
    }
}

public sealed class IdentityServiceState
{
    public Guid Id { get; set; }
    public string ServiceName { get; set; } = string.Empty;
    public string SchemaVersion { get; set; } = string.Empty;
    public DateTimeOffset InitializedAtUtc { get; set; }
    public DateTimeOffset LastVerifiedAtUtc { get; set; }
}

public sealed class UserAccount
{
    public Guid Id { get; set; }
    public string Username { get; set; } = string.Empty;
    public string NormalizedUsername { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string NormalizedEmail { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string DisplayName { get; set; } = string.Empty;
    public string? AvatarUrl { get; set; }
    public string? CoverUrl { get; set; }
    public string? Bio { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
}

public sealed class FriendshipEntity
{
    public Guid Id { get; set; }
    public Guid LowUserId { get; set; }
    public Guid HighUserId { get; set; }
    public Guid RequesterId { get; set; }
    public Guid RecipientId { get; set; }
    public string Status { get; set; } = string.Empty;
    public DateTimeOffset CreatedAtUtc { get; set; }
    public DateTimeOffset UpdatedAtUtc { get; set; }
    public DateTimeOffset? AcceptedAtUtc { get; set; }
}
