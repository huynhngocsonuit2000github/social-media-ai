using IdentityService.Data;
using IdentityService.Health;
using IdentityService.Options;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.Extensions.Options;
using SocialMedia.Contracts;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "identity-service";
const string serviceVersion = "1.0.0-foundation";

builder.Services.Configure<JwtOptions>(builder.Configuration.GetSection(JwtOptions.SectionName));

builder.Services.AddDbContext<IdentityDbContext>((serviceProvider, options) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var databaseProvider = configuration["Database:Provider"] ?? "PostgreSQL";
    if (string.Equals(databaseProvider, "InMemory", StringComparison.OrdinalIgnoreCase))
    {
        var inMemoryName = configuration["Database:InMemoryName"] ?? "identity-foundation-db";
        options.UseInMemoryDatabase(inMemoryName);
        return;
    }

    var configuredConnection = configuration.GetConnectionString("DefaultConnection");
    var connectionString = string.IsNullOrWhiteSpace(configuredConnection)
        ? "Host=localhost;Port=5433;Database=identity_db;Username=identity_user"
        : configuredConnection;
    options.UseNpgsql(connectionString);
});

builder.Services
    .AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<IdentityDatabaseHealthCheck>("database", tags: ["ready"]);

builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

await InitializeDatabaseSafelyAsync(app);

app.MapHealthChecks("/health");
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")
});

app.MapGet("/api/health", BuildHealthResponseAsync);
app.MapGet("/api/identity/health", BuildHealthResponseAsync);
app.MapGet("/api/identity/status", BuildStatusResponseAsync);

app.Run();

static async Task InitializeDatabaseSafelyAsync(WebApplication app)
{
    var autoInit = app.Configuration.GetValue("Database:InitializeOnStartup", true);
    if (!autoInit)
    {
        return;
    }

    using var scope = app.Services.CreateScope();
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("IdentityStartup");
    var dbContext = scope.ServiceProvider.GetRequiredService<IdentityDbContext>();

    try
    {
        await dbContext.Database.EnsureCreatedAsync();

        var existing = await dbContext.ServiceStateRecords.FirstOrDefaultAsync();
        var now = DateTimeOffset.UtcNow;
        if (existing is null)
        {
            dbContext.ServiceStateRecords.Add(new IdentityServiceState
            {
                Id = Guid.NewGuid(),
                ServiceName = serviceName,
                SchemaVersion = "task-001",
                InitializedAtUtc = now,
                LastVerifiedAtUtc = now
            });
        }
        else
        {
            existing.LastVerifiedAtUtc = now;
        }

        await dbContext.SaveChangesAsync();
    }
    catch (Exception ex)
    {
        // Keep HTTP liveness and health endpoints reachable even when DB is temporarily unavailable.
        logger.LogWarning(ex, "Identity database initialization could not complete during startup.");
    }
}

static async Task<IResult> BuildHealthResponseAsync(
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    var status = dbInfo.Connected ? "Healthy" : "Unhealthy";
    var payload = new ServiceHealthResponse(serviceName, status, DateTimeOffset.UtcNow, dbInfo);

    return dbInfo.Connected
        ? Results.Ok(payload)
        : Results.Json(payload, statusCode: StatusCodes.Status503ServiceUnavailable);
}

static async Task<IResult> BuildStatusResponseAsync(
    IdentityDbContext dbContext,
    IHostEnvironment environment,
    IOptions<JwtOptions> jwtOptions,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    long recordCount = 0;
    if (dbInfo.Connected)
    {
        recordCount = await dbContext.ServiceStateRecords.LongCountAsync(cancellationToken);
    }

    var payload = new ServiceStatusResponse(
        Service: serviceName,
        Version: serviceVersion,
        Environment: environment.EnvironmentName,
        Status: dbInfo.Connected ? "Healthy" : "Degraded",
        TimestampUtc: DateTimeOffset.UtcNow,
        Database: dbInfo,
        FoundationRecordCount: recordCount,
        AuthConfigurationReady: jwtOptions.Value.IsConfigured);

    return Results.Ok(payload);
}

static async Task<DatabaseHealthInfo> CheckDatabaseAsync(
    IdentityDbContext dbContext,
    CancellationToken cancellationToken)
{
    var provider = dbContext.Database.ProviderName ?? "Unknown";
    var databaseName = dbContext.Database.IsRelational()
        ? dbContext.Database.GetDbConnection().Database
        : "InMemory";

    try
    {
        var connected = await dbContext.Database.CanConnectAsync(cancellationToken);
        return new DatabaseHealthInfo(
            Connected: connected,
            Provider: provider,
            DatabaseName: databaseName,
            Message: connected ? "Connected" : "Unable to connect");
    }
    catch (Exception ex)
    {
        return new DatabaseHealthInfo(
            Connected: false,
            Provider: provider,
            DatabaseName: databaseName,
            Message: ex.Message);
    }
}

namespace IdentityService
{
    public sealed class IdentityServiceEntryPoint { }
}
