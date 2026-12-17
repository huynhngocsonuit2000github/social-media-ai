using System.Net.Http.Json;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using SocialMedia.Contracts;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "api-gateway";
const string serviceVersion = "1.0.0-foundation";

var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? ["http://localhost:4200"];

builder.Services.AddCors(options =>
{
    options.AddPolicy("WebClient", policy =>
    {
        policy.WithOrigins(allowedOrigins)
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

builder.Services.AddHttpClient("identity-cluster", client =>
{
    client.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services.AddHttpClient("social-cluster", client =>
{
    client.Timeout = TimeSpan.FromSeconds(5);
});

builder.Services
    .AddReverseProxy()
    .LoadFromConfig(builder.Configuration.GetSection("ReverseProxy"));

builder.Services
    .AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"]);

builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors("WebClient");

app.MapHealthChecks("/health");
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")
});

app.MapGet("/api/health", () => Results.Ok(new ServiceHealthResponse(
    Service: serviceName,
    Status: "Healthy",
    TimestampUtc: DateTimeOffset.UtcNow)));

app.MapGet("/api/gateway/status", async (
    IConfiguration configuration,
    IHttpClientFactory httpClientFactory,
    IHostEnvironment environment,
    CancellationToken cancellationToken) =>
{
    var identityAddress = ResolveClusterAddress(configuration, "identity-cluster", "http://localhost:5001");
    var socialAddress = ResolveClusterAddress(configuration, "social-cluster", "http://localhost:5002");

    var checks = await Task.WhenAll(
        ProbeDownstreamAsync(
            httpClientFactory,
            name: "identity-service",
            clusterId: "identity-cluster",
            routePrefix: "/api/identity",
            baseAddress: identityAddress,
            cancellationToken),
        ProbeDownstreamAsync(
            httpClientFactory,
            name: "social-service",
            clusterId: "social-cluster",
            routePrefix: "/api/social",
            baseAddress: socialAddress,
            cancellationToken));

    var overallStatus = checks.All(c => c.Reachable && string.Equals(c.Status, "Healthy", StringComparison.OrdinalIgnoreCase))
        ? "Healthy"
        : "Degraded";

    return Results.Ok(new GatewayStatusResponse(
        Service: serviceName,
        Version: serviceVersion,
        Environment: environment.EnvironmentName,
        Status: overallStatus,
        TimestampUtc: DateTimeOffset.UtcNow,
        DownstreamServices: checks));
});

app.MapReverseProxy();

app.Run();

static string ResolveClusterAddress(IConfiguration configuration, string clusterId, string fallback)
{
    var destinationsSection = configuration.GetSection($"ReverseProxy:Clusters:{clusterId}:Destinations");
    foreach (var destination in destinationsSection.GetChildren())
    {
        var address = destination["Address"];
        if (!string.IsNullOrWhiteSpace(address))
        {
            return address.TrimEnd('/');
        }
    }

    return fallback;
}

static async Task<DownstreamServiceHealth> ProbeDownstreamAsync(
    IHttpClientFactory httpClientFactory,
    string name,
    string clusterId,
    string routePrefix,
    string baseAddress,
    CancellationToken cancellationToken)
{
    try
    {
        var client = httpClientFactory.CreateClient(clusterId);
        using var response = await client.GetAsync($"{baseAddress}/api/health", cancellationToken);
        var health = await response.Content.ReadFromJsonAsync<ServiceHealthResponse>(cancellationToken: cancellationToken);

        return new DownstreamServiceHealth(
            Name: name,
            ClusterId: clusterId,
            RoutePrefix: routePrefix,
            BaseAddress: baseAddress,
            Status: health?.Status ?? (response.IsSuccessStatusCode ? "Healthy" : "Unhealthy"),
            Reachable: true,
            Database: health?.Database);
    }
    catch (Exception ex)
    {
        return new DownstreamServiceHealth(
            Name: name,
            ClusterId: clusterId,
            RoutePrefix: routePrefix,
            BaseAddress: baseAddress,
            Status: "Unreachable",
            Reachable: false,
            Database: new DatabaseHealthInfo(false, "Unknown", Message: ex.Message));
    }
}

namespace ApiGateway
{
    public sealed class ApiGatewayEntryPoint { }
}
