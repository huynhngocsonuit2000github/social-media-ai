using Microsoft.EntityFrameworkCore;

namespace SocialService.Data;

public sealed class SocialDbContext(DbContextOptions<SocialDbContext> options) : DbContext(options)
{
    public DbSet<SocialServiceState> ServiceStateRecords => Set<SocialServiceState>();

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
