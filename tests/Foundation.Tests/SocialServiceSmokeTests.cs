using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using SocialMedia.Contracts;
using SocialService;

namespace Foundation.Tests;

public sealed class SocialServiceFactory : WebApplicationFactory<SocialServiceEntryPoint>
{
    private readonly string _dbName = $"social-smoke-{Guid.NewGuid():N}";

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

public sealed class SocialServiceSmokeTests(SocialServiceFactory factory)
    : IClassFixture<SocialServiceFactory>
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
        var status = await client.GetFromJsonAsync<ServiceStatusResponse>("/api/social/status");

        Assert.NotNull(health);
        Assert.Equal("social-service", health.Service);
        Assert.Equal("Healthy", health.Status);
        Assert.NotNull(health.Database);
        Assert.True(health.Database.Connected);

        Assert.NotNull(status);
        Assert.Equal("social-service", status.Service);
        Assert.Equal("Healthy", status.Status);
        Assert.True(status.Database.Connected);
        Assert.True(status.FoundationRecordCount >= 1);
    }
}
