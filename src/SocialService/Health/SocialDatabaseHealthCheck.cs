using Microsoft.Extensions.Diagnostics.HealthChecks;
using SocialService.Data;

namespace SocialService.Health;

public sealed class SocialDatabaseHealthCheck(SocialDbContext dbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await dbContext.Database.CanConnectAsync(cancellationToken);
            return canConnect
                ? HealthCheckResult.Healthy("Social database connection succeeded.")
                : HealthCheckResult.Unhealthy("Social database connection returned false.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Social database connection failed.", ex);
        }
    }
}
