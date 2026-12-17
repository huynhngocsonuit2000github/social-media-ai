using Microsoft.EntityFrameworkCore;

namespace IdentityService.Data;

public sealed class IdentityDbContext(DbContextOptions<IdentityDbContext> options) : DbContext(options)
{
    public DbSet<IdentityServiceState> ServiceStateRecords => Set<IdentityServiceState>();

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
