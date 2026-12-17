using System.Text.Json;
using IdentityService.Data;
using Microsoft.EntityFrameworkCore;
using SocialMedia.Contracts;
using SocialService.Data;

namespace Foundation.Tests;

public sealed class ServiceContractTests
{
    [Fact]
    public void ServiceDbContexts_OwnDistinctSchemasAndTables()
    {
        var identityOptions = new DbContextOptionsBuilder<IdentityDbContext>()
            .UseInMemoryDatabase($"contract-id-{Guid.NewGuid():N}")
            .Options;
        var socialOptions = new DbContextOptionsBuilder<SocialDbContext>()
            .UseInMemoryDatabase($"contract-soc-{Guid.NewGuid():N}")
            .Options;

        using var identityDb = new IdentityDbContext(identityOptions);
        using var socialDb = new SocialDbContext(socialOptions);

        var identityEntity = identityDb.Model.FindEntityType(typeof(IdentityServiceState));
        var socialEntity = socialDb.Model.FindEntityType(typeof(SocialServiceState));

        Assert.NotNull(identityEntity);
        Assert.NotNull(socialEntity);
        Assert.Equal("identity", identityEntity.GetSchema());
        Assert.Equal("social", socialEntity.GetSchema());
    }

    [Fact]
    public void SharedContracts_RoundTripThroughJsonSerialization()
    {
        var descriptor = new UserIdentityDescriptor(Guid.NewGuid(), "alice", "Alice");
        var json = JsonSerializer.Serialize(descriptor);
        var roundTripped = JsonSerializer.Deserialize<UserIdentityDescriptor>(json);

        Assert.Equal(descriptor, roundTripped);
    }
}
