using System.Net;
using System.Net.Http.Json;
using IdentityService;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SocialMedia.Contracts;

namespace Foundation.Tests;

public sealed class IdentityServiceFactory : WebApplicationFactory<IdentityServiceEntryPoint>
{
    private readonly string _dbName = $"identity-smoke-{Guid.NewGuid():N}";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config) =>
        {
            config.AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Database:Provider"] = "InMemory",
                ["Database:InMemoryName"] = _dbName,
                ["Database:InitializeOnStartup"] = "true"
            });
        });
    }
}

public sealed class IdentityServiceSmokeTests(IdentityServiceFactory factory)
    : IClassFixture<IdentityServiceFactory>
{
    [Fact]
    public async Task HealthAndLiveEndpoints_ReturnOk()
    {
        using var client = factory.CreateClient();

        var healthResponse = await client.GetAsync("/health");
        var liveResponse = await client.GetAsync("/health/live");

        Assert.Equal(HttpStatusCode.OK, healthResponse.StatusCode);
        Assert.Equal(HttpStatusCode.OK, liveResponse.StatusCode);
    }

    [Fact]
    public async Task ApiHealthAndStatus_ReportConnectedDatabaseAndSeededState()
    {
        using var client = factory.CreateClient();

        var health = await client.GetFromJsonAsync<ServiceHealthResponse>("/api/health");
        var status = await client.GetFromJsonAsync<ServiceStatusResponse>("/api/identity/status");

        Assert.NotNull(health);
        Assert.Equal("identity-service", health.Service);
        Assert.Equal("Healthy", health.Status);
        Assert.NotNull(health.Database);
        Assert.True(health.Database.Connected);

        Assert.NotNull(status);
        Assert.Equal("identity-service", status.Service);
        Assert.Equal("Healthy", status.Status);
        Assert.True(status.Database.Connected);
        Assert.True(status.FoundationRecordCount >= 1);
    }
}
