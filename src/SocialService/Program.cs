using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Diagnostics.HealthChecks;
using Microsoft.IdentityModel.Tokens;
using SocialMedia.Contracts;
using SocialService.Data;
using SocialService.Health;

var builder = WebApplication.CreateBuilder(args);

const string serviceName = "social-service";
const string serviceVersion = "1.0.0-foundation";

builder.Services.AddDbContext<SocialDbContext>((serviceProvider, options) =>
{
    var configuration = serviceProvider.GetRequiredService<IConfiguration>();
    var databaseProvider = configuration["Database:Provider"] ?? "PostgreSQL";
    if (string.Equals(databaseProvider, "InMemory", StringComparison.OrdinalIgnoreCase))
    {
        var inMemoryName = configuration["Database:InMemoryName"] ?? "social-foundation-db";
        options.UseInMemoryDatabase(inMemoryName);
        return;
    }

    var configuredConnection = configuration.GetConnectionString("DefaultConnection");
    var connectionString = string.IsNullOrWhiteSpace(configuredConnection)
        ? "Host=localhost;Port=5434;Database=social_db;Username=social_user"
        : configuredConnection;
    options.UseNpgsql(connectionString);
});

builder.Services
    .AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        var jwtSection = builder.Configuration.GetSection("Jwt");
        var issuer = jwtSection["Issuer"];
        var audience = jwtSection["Audience"];
        var signingKey = jwtSection["SigningKey"];

        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuer = !string.IsNullOrWhiteSpace(issuer),
            ValidIssuer = issuer,
            ValidateAudience = !string.IsNullOrWhiteSpace(audience),
            ValidAudience = audience,
            ValidateIssuerSigningKey = !string.IsNullOrWhiteSpace(signingKey),
            IssuerSigningKey = !string.IsNullOrWhiteSpace(signingKey)
                ? new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey))
                : null,
            ValidateLifetime = true,
            ClockSkew = TimeSpan.FromMinutes(1),
            NameClaimType = JwtRegisteredClaimNames.UniqueName
        };
    });

builder.Services.AddAuthorization();

builder.Services
    .AddHealthChecks()
    .AddCheck("self", () => HealthCheckResult.Healthy(), tags: ["live"])
    .AddCheck<SocialDatabaseHealthCheck>("database", tags: ["ready"]);

builder.Services.AddOpenApi();

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

await InitializeDatabaseSafelyAsync(app);

app.UseAuthentication();
app.UseAuthorization();

app.MapHealthChecks("/health");
app.MapHealthChecks("/health/live", new HealthCheckOptions
{
    Predicate = check => check.Tags.Contains("live")
});

app.MapGet("/api/health", BuildHealthResponseAsync);
app.MapGet("/api/social/health", BuildHealthResponseAsync);
app.MapGet("/api/social/status", BuildStatusResponseAsync);
app.MapGet("/api/social/me", (ClaimsPrincipal principal) =>
{
    var sub = principal.FindFirstValue(JwtRegisteredClaimNames.Sub)
        ?? principal.FindFirstValue(ClaimTypes.NameIdentifier);
    if (!Guid.TryParse(sub, out var userId))
    {
        return Results.Unauthorized();
    }

    var username = principal.FindFirstValue(JwtRegisteredClaimNames.UniqueName)
        ?? principal.Identity?.Name
        ?? string.Empty;
    var displayName = principal.FindFirstValue("display_name") ?? username;

    return Results.Ok(new UserIdentityDescriptor(userId, username, displayName));
}).RequireAuthorization();

app.Run();

static async Task InitializeDatabaseSafelyAsync(WebApplication app)
{
    var autoInit = app.Configuration.GetValue("Database:InitializeOnStartup", true);
    if (!autoInit)
    {
        return;
    }

    using var scope = app.Services.CreateScope();
    var logger = scope.ServiceProvider.GetRequiredService<ILoggerFactory>().CreateLogger("SocialStartup");
    var dbContext = scope.ServiceProvider.GetRequiredService<SocialDbContext>();

    try
    {
        await dbContext.Database.EnsureCreatedAsync();

        var existing = await dbContext.ServiceStateRecords.FirstOrDefaultAsync();
        var now = DateTimeOffset.UtcNow;
        if (existing is null)
        {
            dbContext.ServiceStateRecords.Add(new SocialServiceState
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
        logger.LogWarning(ex, "Social database initialization could not complete during startup.");
    }
}

static async Task<IResult> BuildHealthResponseAsync(
    SocialDbContext dbContext,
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
    SocialDbContext dbContext,
    IHostEnvironment environment,
    IConfiguration configuration,
    CancellationToken cancellationToken)
{
    var dbInfo = await CheckDatabaseAsync(dbContext, cancellationToken);
    long recordCount = 0;
    if (dbInfo.Connected)
    {
        recordCount = await dbContext.ServiceStateRecords.LongCountAsync(cancellationToken);
    }

    var jwtIssuer = configuration["Jwt:Issuer"];
    var jwtAudience = configuration["Jwt:Audience"];
    var authReady = !string.IsNullOrWhiteSpace(jwtIssuer) && !string.IsNullOrWhiteSpace(jwtAudience);

    var payload = new ServiceStatusResponse(
        Service: serviceName,
        Version: serviceVersion,
        Environment: environment.EnvironmentName,
        Status: dbInfo.Connected ? "Healthy" : "Degraded",
        TimestampUtc: DateTimeOffset.UtcNow,
        Database: dbInfo,
        FoundationRecordCount: recordCount,
        AuthConfigurationReady: authReady);

    return Results.Ok(payload);
}

static async Task<DatabaseHealthInfo> CheckDatabaseAsync(
    SocialDbContext dbContext,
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

namespace SocialService
{
    public sealed class SocialServiceEntryPoint { }
}
