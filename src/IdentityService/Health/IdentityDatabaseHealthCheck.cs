using IdentityService.Data;
using Microsoft.Extensions.Diagnostics.HealthChecks;

namespace IdentityService.Health;

public sealed class IdentityDatabaseHealthCheck(IdentityDbContext dbContext) : IHealthCheck
{
    public async Task<HealthCheckResult> CheckHealthAsync(
        HealthCheckContext context,
        CancellationToken cancellationToken = default)
    {
        try
        {
            var canConnect = await dbContext.Database.CanConnectAsync(cancellationToken);
            return canConnect
                ? HealthCheckResult.Healthy("Identity database connection succeeded.")
                : HealthCheckResult.Unhealthy("Identity database connection returned false.");
        }
        catch (Exception ex)
        {
            return HealthCheckResult.Unhealthy("Identity database connection failed.", ex);
        }
    }
}
