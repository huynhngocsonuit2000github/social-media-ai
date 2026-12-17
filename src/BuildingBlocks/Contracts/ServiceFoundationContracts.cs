namespace SocialMedia.Contracts;

/// <summary>
/// Standardized health payload returned by gateway and domain microservices.
/// </summary>
public sealed record ServiceHealthResponse(
    string Service,
    string Status,
    DateTimeOffset TimestampUtc,
    DatabaseHealthInfo? Database = null);

/// <summary>
/// Database connectivity summary included in service health and status responses.
/// </summary>
public sealed record DatabaseHealthInfo(
    bool Connected,
    string Provider,
    string? DatabaseName = null,
    string? Message = null);

/// <summary>
/// Service metadata and operational readiness summary for foundation verification.
/// </summary>
public sealed record ServiceStatusResponse(
    string Service,
    string Version,
    string Environment,
    string Status,
    DateTimeOffset TimestampUtc,
    DatabaseHealthInfo Database,
    long FoundationRecordCount,
    bool AuthConfigurationReady);

/// <summary>
/// Gateway status response aggregating YARP cluster health across downstream services.
/// </summary>
public sealed record GatewayStatusResponse(
    string Service,
    string Version,
    string Environment,
    string Status,
    DateTimeOffset TimestampUtc,
    IReadOnlyList<DownstreamServiceHealth> DownstreamServices);

/// <summary>
/// Health summary for an upstream service reached through the API gateway.
/// </summary>
public sealed record DownstreamServiceHealth(
    string Name,
    string ClusterId,
    string RoutePrefix,
    string BaseAddress,
    string Status,
    bool Reachable,
    DatabaseHealthInfo? Database = null);

/// <summary>
/// Initial cross-service identity descriptor contract reserved for subsequent feature tasks.
/// </summary>
public sealed record UserIdentityDescriptor(
    Guid UserId,
    string Username,
    string DisplayName);

/// <summary>
/// Standardized problem payload for REST API error responses.
/// </summary>
public sealed record ApiErrorResponse(
    string Code,
    string Message,
    DateTimeOffset TimestampUtc);
